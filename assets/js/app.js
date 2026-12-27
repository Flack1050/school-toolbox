/* Точка входа: тема, звук, мобильное меню, профиль и запуск модулей */
(function (S) {
  'use strict';

  const { $, $$ } = S;
  const st = S.storage;
  let shellInitialized = false;
  let sidebarOpen = false;
  let lastStorageError = 0;

  function applyTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    const icon = document.getElementById('themeIcon');
    if (icon) icon.setAttribute('href', next === 'dark' ? '#i-sun' : '#i-moon');
    const button = $('#themeBtn');
    if (button) {
      const action = next === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';
      button.setAttribute('aria-label', action);
      button.title = action;
    }
    const select = $('#themeSelect');
    if (select) select.value = next;
    const meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', next === 'light' ? '#f6f7fb' : '#0a0b0f');
  }

  function setTheme(theme) {
    if (theme !== 'light' && theme !== 'dark') return;
    st.set('theme', theme);
    applyTheme(theme);
  }

  function syncProfile() {
    const initial = $('#profileInitial');
    const link = $('#profileLink');
    if (initial) initial.textContent = S.fmt.initials(S.store.data.profile.name);
    if (link) {
      const name = S.store.data.profile.name;
      link.setAttribute('aria-label', name ? `Профиль и настройки: ${name}` : 'Профиль и настройки');
    }
  }

  function setSidebar(nextOpen, options = {}) {
    const sidebar = $('#sidebar');
    const backdrop = $('#sidebarBackdrop');
    const menu = $('#menuBtn');
    const workspace = $('.workspace');
    if (!sidebar || !backdrop || !menu || !workspace) return;
    sidebarOpen = Boolean(nextOpen);
    sidebar.classList.toggle('open', sidebarOpen);
    backdrop.classList.toggle('open', sidebarOpen);
    document.body.classList.toggle('sidebar-open', sidebarOpen);
    menu.setAttribute('aria-expanded', String(sidebarOpen));
    workspace.inert = sidebarOpen;
    if (sidebarOpen) {
      const target = sidebar.querySelector('.nav-link.active') || sidebar.querySelector('a[href], button:not([disabled])');
      if (target) setTimeout(() => target.focus({ preventScroll: true }), 20);
    } else if (options.restoreFocus !== false) {
      const menuButton = $('#menuBtn');
      if (menuButton) menuButton.focus({ preventScroll: true });
    }
  }

  function openSidebar() {
    if (window.innerWidth > 960) return;
    setSidebar(true);
  }

  function closeSidebar(options = {}) {
    if (!sidebarOpen) return;
    setSidebar(false, options);
  }

  function trapSidebarFocus(event) {
    if (!sidebarOpen || event.key !== 'Tab') return;
    const sidebar = $('#sidebar');
    if (!sidebar) return;
    const focusable = Array.from(sidebar.querySelectorAll('a[href], button:not([disabled])')).filter(element => element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (!sidebar.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  }

  function bindSidebar() {
    const menu = $('#menuBtn');
    const backdrop = $('#sidebarBackdrop');
    const sidebar = $('#sidebar');
    if (!menu || !backdrop || !sidebar) return;
    menu.addEventListener('click', () => setSidebar(!sidebarOpen));
    backdrop.addEventListener('click', () => closeSidebar());
    sidebar.addEventListener('click', event => {
      if (event.target.closest('a[href]')) closeSidebar();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && sidebarOpen) {
        closeSidebar();
        return;
      }
      trapSidebarFocus(event);
    });
    const media = window.matchMedia('(max-width: 960px)');
    const onChange = () => { if (!media.matches) closeSidebar({ restoreFocus: false }); };
    if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
    else if (typeof media.addListener === 'function') media.addListener(onChange);
    window.addEventListener('resize', () => { if (window.innerWidth > 960 && sidebarOpen) closeSidebar({ restoreFocus: false }); });
    S.on('route', () => { if (sidebarOpen) closeSidebar(); });
    S.shell = { closeSidebar, openSidebar };
  }

  function bindThemeAndSound() {
    const themeButton = $('#themeBtn');
    const themeSelect = $('#themeSelect');
    if (themeButton) {
      themeButton.addEventListener('click', () => {
        const current = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
        setTheme(current === 'dark' ? 'light' : 'dark');
      });
    }
    if (themeSelect) themeSelect.addEventListener('change', event => setTheme(event.target.value));

    const soundToggle = $('#soundToggle');
    if (soundToggle) {
      soundToggle.checked = st.get('sound', true) !== false;
      soundToggle.addEventListener('change', event => st.set('sound', event.target.checked));
    }
    const soundTest = $('#soundTest');
    if (soundTest) {
      soundTest.addEventListener('click', () => {
        if (typeof S.unlockAudio === 'function') S.unlockAudio();
        if (typeof S.beep === 'function') S.beep();
      });
    }
    applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }

  function bindProfile() {
    syncProfile();
    S.on('study:changed', detail => {
      if (detail && detail.reason === 'profile:update') syncProfile();
    });
  }

  function bindStorageErrors() {
    S.on('storage-error', () => {
      const now = Date.now();
      if (now - lastStorageError < 4000) return;
      lastStorageError = now;
      S.ui.toast('Не удалось сохранить данные: локальное хранилище переполнено или недоступно. Экспортируйте резервную копию и освободите место.', 'error', 6500);
    });
  }

  function showStartupDiagnostics() {
    if (!shellInitialized) return;
    if (!st.available()) {
      S.ui.toast('Локальное хранилище недоступно: изменения не сохранятся после перезагрузки страницы.', 'error', 6000);
    } else if (S.store.corruptRecovered) {
      S.ui.toast('Не удалось прочитать сохранённые данные Study Hub. Повреждённая копия сохранена, приложение запущено с чистыми данными.', 'error', 7000);
    }
    try {
      const flash = sessionStorage.getItem('stb:flash');
      if (flash) {
        sessionStorage.removeItem('stb:flash');
        S.ui.toast(flash, 'success', 3300);
      }
    } catch (error) { /* sessionStorage недоступен */ }
  }

  function bindShell() {
    if (shellInitialized) return;
    shellInitialized = true;
    bindThemeAndSound();
    bindSidebar();
    bindProfile();
    bindStorageErrors();
    const skip = $('#skipLink');
    const main = $('#main');
    if (skip && main) {
      skip.addEventListener('click', () => {
        main.focus({ preventScroll: true });
        main.scrollIntoView({ block: 'start' });
      });
    }
    // Синхронизируем тему между вкладками браузера
    window.addEventListener('storage', event => {
      if (event.key === 'stb:theme') {
        const next = st.get('theme', 'dark');
        applyTheme(next === 'light' ? 'light' : 'dark');
      }
    });
  }

  S.modules.push(bindShell);

  document.addEventListener('DOMContentLoaded', () => {
    S.modules.forEach(init => init());
    S.nav.start();
    showStartupDiagnostics();
    // Уведомить модули о готовности оболочки (используется поиском и горячими клавишами)
    S.emit('app:ready');
  });
})(window.STB);
