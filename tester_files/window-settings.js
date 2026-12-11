(() => {
    const css = document.createElement('style');
    css.textContent = `
      #geo-gear, #geo-settings { color: #eef0f5; font-family: "Segoe UI", sans-serif; }
      #geo-gear { position: fixed; right: 24px; bottom: 24px; z-index: 20; width: 48px;
        height: 48px; display:grid;place-items:center; background:#1b202b; border:1px solid #444d61;
        border-radius:14px; cursor:pointer; font:28px/1 "Segoe UI Symbol",sans-serif; }
      #geo-gear:hover { color:#edc980; border-color:#c49f63; }
      #geo-settings { position:fixed;inset:auto 24px 84px auto;margin:0;
        width:min(340px,calc(100vw - 48px));box-sizing:border-box;max-height:70vh;overflow:auto;
        border:1px solid #464d5c;border-radius:16px;padding:20px;background:#1a1e28;color-scheme:dark; }
      #geo-settings::backdrop {background:#080b1280;}
      #geo-settings header {display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;}
      #geo-settings h2 {margin:0;font-size:22px;}
      #geo-settings button {color:inherit;background:transparent;border:0;font-size:22px;cursor:pointer;}
      #geo-settings fieldset {margin:0;padding:0;border:0;}
      #geo-settings legend {font-size:14px;color:#bcc3cf;margin-bottom:8px;}
      #geo-settings label {display:flex;align-items:center;gap:12px;padding:10px 6px;cursor:pointer;}
      #geo-settings input {accent-color:#e7bc70;}
      #geo-settings small {display:block;color:#aab1bf;margin-top:3px;}
      #geo-settings [role=alert]:empty {display:none;}
      #geo-gear:focus-visible,#geo-settings :focus-visible {outline:2px solid #e7bc70;outline-offset:3px;}
    `;
    document.head.append(css);
    const gear = document.createElement('button');
    gear.id = 'geo-gear';
    gear.type = 'button';
    gear.textContent = '⚙';
    gear.setAttribute('aria-label', 'Настройки');
    gear.setAttribute('aria-haspopup', 'dialog');
    gear.title = 'Настройки';
    const panel = document.createElement('dialog');
    panel.id = 'geo-settings';
    panel.setAttribute('aria-labelledby', 'geo-settings-title');
    panel.innerHTML = `<header><h2 id="geo-settings-title">Настройки</h2>
      <button type="button" aria-label="Закрыть настройки">×</button></header>
      <fieldset><legend>Режим окна</legend>
      <label><input type="radio" name="window-mode" value="fullscreen"><span>Полный экран<small>Без рамки и панели задач</small></span></label>
      <label><input type="radio" name="window-mode" value="maximized"><span>Развёрнутое окно<small>Во весь рабочий стол, с панелью задач</small></span></label>
      <label><input type="radio" name="window-mode" value="windowed"><span>В окне<small>Размер можно менять вручную</small></span></label>
      </fieldset>
      <fieldset><legend>Тема оформления</legend>
      <label><input type="radio" name="geo-theme" value="auto"><span>Как в системе<small>Следовать настройкам Windows</small></span></label>
      <label><input type="radio" name="geo-theme" value="dark"><span>Тёмная</span></label>
      <label><input type="radio" name="geo-theme" value="light"><span>Светлая</span></label>
      </fieldset><p role="alert"></p>`;
    document.body.append(gear, panel);
    const fields = panel.querySelector('fieldset');
    const themeFields = panel.querySelector('fieldset[name="geo-theme"]') || panel.querySelectorAll('fieldset')[1];
    const error = panel.querySelector('[role=alert]');
    const select = mode => {
        for (const radio of fields.querySelectorAll('input')) radio.checked = radio.value === mode;
    };
    const selectTheme = mode => {
        for (const radio of themeFields.querySelectorAll('input')) radio.checked = radio.value === mode;
    };
    gear.disabled = !window.pywebview?.api?.get_window_mode;
    window.addEventListener('pywebviewready', () => { gear.disabled = false; });
    gear.onclick = async () => {
        panel.showModal();
        fields.disabled = true;
        error.textContent = '';
        selectTheme(window.geoTheme ? window.geoTheme.get() : 'auto');
        try { select(await window.pywebview.api.get_window_mode()); }
        catch { error.textContent = 'Не удалось прочитать режим окна.'; }
        finally { fields.disabled = false; }
    };
    fields.onchange = async event => {
        fields.disabled = true;
        error.textContent = '';
        try { select(await window.pywebview.api.set_window_mode(event.target.value)); }
        catch {
            error.textContent = 'Не удалось применить или сохранить режим.';
            select(await window.pywebview.api.get_window_mode());
        }
        finally { fields.disabled = false; }
    };
    themeFields.onchange = event => {
        if (window.geoTheme) window.geoTheme.set(event.target.value);
    };
    window.addEventListener('geo-window-mode', event => select(event.detail));
    panel.querySelector('button').onclick = () => panel.close();
    panel.addEventListener('close', () => gear.focus());
})();
