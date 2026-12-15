/* SPA-навигация на hash: работает без сервера и в подпапке GitHub Pages */
(function (S) {
  const VIEWS = ['home', 'pomodoro', 'qr', 'converter', 'calculator', 'settings'];
  function show() {
    const id = location.hash.slice(1);
    const view = VIEWS.includes(id) ? id : 'home';
    document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === view));
    document.querySelectorAll('#nav a').forEach(a => {
      const on = a.dataset.view === view;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = view === 'home' ? 'School Toolbox' : S.$('#nav a.active span').textContent + ' · School Toolbox';
    S.currentView = view;
    window.scrollTo(0, 0);
  }
  S.modules.push(() => { window.addEventListener('hashchange', show); show(); });
})(window.STB);
