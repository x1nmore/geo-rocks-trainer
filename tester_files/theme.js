/* Общая тема приложения: auto (как в системе) / dark / light.
   Хранится в localStorage и применяется на всех страницах одного адреса. */
(() => {
    const KEY = 'geo-theme';
    const apply = mode => {
        if (mode === 'dark' || mode === 'light') document.documentElement.dataset.theme = mode;
        else delete document.documentElement.dataset.theme;
    };
    const current = () => {
        try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; }
    };
    const set = mode => {
        try { localStorage.setItem(KEY, mode); } catch { /* приватный режим */ }
        apply(mode);
    };
    apply(current());
    window.addEventListener('storage', event => { if (event.key === KEY) apply(current()); });
    window.geoTheme = { get: current, set };
})();
