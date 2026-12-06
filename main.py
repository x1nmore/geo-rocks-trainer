import json
import os
from urllib.parse import urlsplit
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock, Thread

import webview


class AssetHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        page = urlsplit(self.path).path
        if page in ("/", "/index.html"):
            # Добавляем управление окном только к главному меню приложения.
            menu = (Path(self.directory) / "index.html").read_bytes()
            script = b'<script defer src="/window-settings.js"></script>'
            closing = menu.lower().rfind(b"</body>")
            data = menu[:closing] + script + menu[closing:] if closing >= 0 else menu + script
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
            return
        if page not in ("/minerals.html", "/rocks.html"):
            return super().do_GET()
        topic = Path(page).stem
        try:
            progress_file = self.server.profile / (topic + ".json")
            progress = json.loads(progress_file.read_text("utf8")) if progress_file.exists() else None
            value = json.dumps(progress, ensure_ascii=True).replace("<", r"\u003c")
            page_text = (Path(self.directory) / (topic + ".html")).read_text("utf8")
            marker = "<!-- GEO_DESKTOP -->"
            if marker not in page_text:
                raise ValueError("Trainer version mismatch")
            data = page_text.replace(marker, "<script>window.geoProgress=" + value + ";</script>", 1).encode()
        except (OSError, ValueError):
            self.send_error(500, "Cannot open trainer or saved progress")
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path not in ("/progress/minerals", "/progress/rocks"):
            self.send_error(404)
            return
        origin = "http://127.0.0.1:" + str(self.server.server_port)
        if self.headers.get("Origin") != origin or self.headers.get_content_type() != "application/json":
            self.send_error(403)
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 65536:
                raise ValueError()
            stats = json.loads(self.rfile.read(length))
            if (not isinstance(stats, dict) or type(stats.get("n")) is not int
                    or type(stats.get("ok")) is not int or not 0 <= stats["ok"] <= stats["n"]
                    or not isinstance(stats.get("weak"), dict)
                    or not all(type(v) is int and v >= 0 for v in stats["weak"].values())):
                raise ValueError()
        except (ValueError, TypeError):
            self.send_error(400)
            return
        destination = self.server.profile / (self.path.split("/")[-1] + ".json")
        try:
            with self.server.write_lock:
                temporary = destination.with_suffix(".tmp")
                with temporary.open("w", encoding="utf8") as stream:
                    json.dump(stats, stream, ensure_ascii=False)
                    stream.flush()
                    os.fsync(stream.fileno())
                temporary.replace(destination)
        except OSError:
            self.send_error(500, "Could not save progress")
            return
        self.send_response(204)
        self.end_headers()


WINDOW_MODES = ("fullscreen", "maximized", "windowed")


class WindowModes:
    def __init__(self, window, path):
        self.window = window
        self.path = path
        self.mode = "windowed"
        self.last_framed = "windowed"
        self.lock = Lock()

    def load(self):
        try:
            mode = json.loads(self.path.read_text("utf8"))["window_mode"]
        except (OSError, ValueError, TypeError, KeyError):
            return "fullscreen"
        return mode if mode in WINDOW_MODES else "fullscreen"

    def get_window_mode(self):
        with self.lock:
            return self.mode

    def _apply(self, mode):
        if mode not in WINDOW_MODES:
            raise ValueError("Неизвестный режим окна")
        if mode == "fullscreen":
            if self.mode != "fullscreen":
                self.last_framed = self.mode
                self.window.toggle_fullscreen()
        else:
            if self.mode == "fullscreen":
                self.window.toggle_fullscreen()
            if mode == "maximized":
                self.window.maximize()
            else:
                self.window.restore()
        self.mode = mode

    def _save(self):
        temporary = self.path.with_suffix(".tmp")
        temporary.write_text(json.dumps({"window_mode": self.mode}), encoding="utf8")
        temporary.replace(self.path)
        return self.mode

    def set_window_mode(self, mode):
        with self.lock:
            self._apply(mode)
            return self._save()

    def toggle_window_mode(self):
        with self.lock:
            self._apply(self.last_framed if self.mode == "fullscreen" else "fullscreen")
            return self._save()

    def start(self):
        self.window.events.shown -= self.start
        with self.lock:
            self._apply(self.load())


def main():
    root = Path(__file__).resolve().parent
    assets = root / "tester_files"
    if not (assets / "index.html").is_file():
        raise FileNotFoundError(f"В папке {assets} не найден index.html")

    profile = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "GeologyTrainer" / "Profile"
    profile.mkdir(parents=True, exist_ok=True)

    # localStorage привязан к адресу и порту. Сохраняем их между запусками.
    host, port = "127.0.0.1", 48176
    handler = partial(AssetHandler, directory=str(assets))
    with ThreadingHTTPServer((host, port), handler) as server:
        server.profile = profile.parent
        server.write_lock = Lock()
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            window = webview.create_window(
                "Геологический тренажёр", f"http://{host}:{port}/index.html",
                fullscreen=False,
            )
            modes = WindowModes(window, profile.parent / "settings.json")
            window.events.shown += modes.start
            window.expose(modes.get_window_mode, modes.set_window_mode, modes.toggle_window_mode)

            def bind_fullscreen_key():
                window.evaluate_js("""
                    document.addEventListener('keydown', event => {
                        if (event.key === 'F11') {
                            event.preventDefault();
                            if (!event.repeat) window.pywebview.api.toggle_window_mode().then(mode => {
                                window.dispatchEvent(new CustomEvent('geo-window-mode', {detail: mode}));
                            });
                        }
                    });
                """)
            window.events.loaded += bind_fullscreen_key
            webview.start(private_mode=False, storage_path=str(profile))
        finally:
            server.shutdown()


if __name__ == "__main__":
    main()
