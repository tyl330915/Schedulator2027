//Light/dark theme handling. Applies the stored theme before first paint (no flash),
//persists the choice in localStorage, and injects the toggle button at the far right
//of the navbar (or as a fixed button on pages without a navbar, e.g. home).
(function() {
    var THEME_KEY = 'schedulator-theme';

    function currentTheme() {
        try {
            return localStorage.getItem(THEME_KEY) || 'light';
        } catch (e) {
            return 'light';
        }
    }

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        try {
            localStorage.setItem(THEME_KEY, theme);
        } catch (e) { /* private mode etc. — ignore */ }

        var btn = document.getElementById('themeToggle');
        if (btn) {
            btn.textContent = theme === 'dark' ? '🌙' : '☀️';
            btn.setAttribute('aria-pressed', theme === 'dark');
            btn.title = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
        }

        //Let components that render with their own colors (e.g. the Chart.js graph)
        //re-apply the theme when it changes.
        try {
            document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: theme } }));
        } catch (e) { /* older browsers — ignore */ }
    }

    function toggleTheme() {
        applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
    }

    //Apply immediately, before the page paints, to avoid a flash of the wrong theme.
    applyTheme(currentTheme());

    document.addEventListener('DOMContentLoaded', function() {
        var btn = document.getElementById('themeToggle');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'themeToggle';
            btn.type = 'button';
            btn.setAttribute('aria-label', 'Toggle light/dark mode');

            var navbar = document.querySelector('.navbar');
            if (navbar) {
                navbar.appendChild(btn); // floats to the far right of the navbar
            } else {
                btn.classList.add('fixed');
                document.body.appendChild(btn);
            }
        }

        applyTheme(currentTheme());
        btn.addEventListener('click', toggleTheme);
    });
})();