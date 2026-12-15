/* Единственный глобальный объект STB: общее пространство имён и обёртка над LocalStorage */
(function (S) {
  const PREFIX = 'stb:';
  S.modules = []; // функции инициализации, их запускает app.js
  S.$ = (sel, root = document) => root.querySelector(sel);
  S.storage = {
    get(key, fallback) {
      try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* хранилище недоступно */ } },
    clearAll() {
      try { Object.keys(localStorage).filter(k => k.startsWith(PREFIX)).forEach(k => localStorage.removeItem(k)); } catch (e) { /* ничего */ }
    }
  };
})(window.STB = window.STB || {});
