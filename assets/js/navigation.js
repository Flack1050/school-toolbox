/* SPA-навигация на hash: поддерживает глубокие ссылки #view/id и работает в подпапке GitHub Pages */
(function (S) {
  'use strict';

  const VIEWS = {
    dashboard: { label: 'Обзор', title: 'Study Hub', section: 'Study Hub' },
    tasks: { label: 'Задания', title: 'Домашние задания', section: 'Study Hub' },
    notes: { label: 'Заметки', title: 'Заметки', section: 'Study Hub' },
    flashcards: { label: 'Карточки', title: 'Карточки', section: 'Study Hub' },
    exams: { label: 'Экзамены', title: 'Экзамены', section: 'Study Hub' },
    pomodoro: { label: 'Pomodoro', title: 'Pomodoro Timer', section: 'Инструменты' },
    qr: { label: 'QR-код', title: 'QR Generator', section: 'Инструменты' },
    converter: { label: 'Конвертер', title: 'File Converter', section: 'Инструменты' },
    calculator: { label: 'Калькулятор', title: 'Smart Calculator', section: 'Инструменты' },
    settings: { label: 'Настройки', title: 'Настройки', section: 'Система' }
  };
  const ALIASES = { home: 'dashboard' };

  function safeDecode(value) {
    try { return decodeURIComponent(value); } catch (error) { return value; }
  }

  function parseHash() {
    const raw = location.hash.replace(/^#/, '');
    const parts = raw.split('/');
    const candidate = ALIASES[parts[0]] || parts[0];
    const view = VIEWS[candidate] ? candidate : 'dashboard';
    const param = parts.length > 1 ? safeDecode(parts.slice(1).join('/')) : null;
    return { view, param: param || null };
  }

  let previousView = null;

  function show() {
    const route = parseHash();
    const meta = VIEWS[route.view];
    S.$$('.view').forEach(element => {
      const active = element.id === route.view;
      element.classList.toggle('active', active);
      element.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    S.$$('#nav [data-view]').forEach(link => {
      const active = link.dataset.view === route.view;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    S.currentView = route.view;
    S.currentParam = route.param;
    document.title = route.view === 'dashboard' ? 'Study Hub · School Toolbox' : `${meta.title} · School Toolbox`;
    const section = S.$('#topbarSection');
    const page = S.$('#topbarPage');
    if (section) section.textContent = meta.section;
    if (page) page.textContent = meta.label;
    window.scrollTo(0, 0);
    S.emit('route', { view: route.view, param: route.param, previous: previousView });
    previousView = route.view;
  }

  function go(view, param) {
    const targetView = VIEWS[view] ? view : 'dashboard';
    const target = '#' + targetView + (param ? '/' + encodeURIComponent(String(param)) : '');
    if (location.hash === target) {
      show();
      return;
    }
    location.hash = target;
  }

  function start() {
    window.addEventListener('hashchange', show);
    show();
  }

  S.nav = { views: VIEWS, parse: parseHash, show, go, start };
  S.go = go;
})(window.STB);
