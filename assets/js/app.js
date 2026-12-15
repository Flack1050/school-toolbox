/* Точка входа: тема, настройки, запуск модулей */
(function (S) {
  const { $ } = S, st = S.storage;

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('#themeBtn').textContent = theme === 'dark' ? 'Светлая тема' : 'Тёмная тема';
    $('#themeSelect').value = theme;
  }
  function setTheme(theme) { st.set('theme', theme); applyTheme(theme); }

  S.modules.push(() => {
    applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
    $('#themeBtn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
    $('#themeSelect').addEventListener('change', e => setTheme(e.target.value));
    $('#soundToggle').checked = st.get('sound', true);
    $('#soundToggle').addEventListener('change', e => st.set('sound', e.target.checked));
    $('#soundTest').addEventListener('click', () => { S.unlockAudio(); S.beep(); });
    $('#resetData').addEventListener('click', () => {
      if (confirm('Удалить все сохранённые настройки, историю и статистику?')) { st.clearAll(); location.reload(); }
    });
  });

  document.addEventListener('DOMContentLoaded', () => S.modules.forEach(init => init()));
})(window.STB);
