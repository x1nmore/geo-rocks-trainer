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
def main():
    root = Path(__file__).resolve().parent #создает путь до данного файла
    assets = root / "tester_files" #папка с тестами хтмл
    if not (assets / "index.html").is_file():
        raise FileNotFoundError(f"в папке {assets} не найден index.html")
    profile = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "GeologyTrainer" / "Profile" #в корне ос делает папку с временными данными
    profile.mkdir(parents=True, exist_ok=True)
    host, port = "127.0.0.1", 48176 #создает локальный сервер с данным айпи на компе
    handler = partial(AssetHandler, directory=assets) #обрабатывает строку с путем и понимает где брать хтмл файлы
    with ThreadingHTTPServer((host, port), handler) as server:
        server.profile = profile.parent
        server.write_lock = Lock()
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            window = webview.create_window(
                "Геологический тренажёр", f"http://{host}:{port}/index.html",
                fullscreen=False,
            )
            def enter_fullscreen():
                window.events.shown -= enter_fullscreen
                window.toggle_fullscreen()
            window.events.shown += enter_fullscreen
            #F11 доступна и в главном меню, и после перехода в тест.
            window.expose(window.toggle_fullscreen)
            def bind_fullscreen_key():
                window.evaluate_js("""
                    document.addEventListener('keydown', event => {
                        if (event.key === 'F11') {
                            event.preventDefault();
                            if (!event.repeat) window.pywebview.api.toggle_fullscreen();
                        }
                    });
                """)
            window.events.loaded += bind_fullscreen_key
            webview.start(private_mode=False, storage_path=str(profile))
        finally:
            server.shutdown()
if __name__ == "__main__":
    main()
