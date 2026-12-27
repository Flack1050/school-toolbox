/* Единственный глобальный объект STB: пространство имён, события, безопасное хранилище и утилиты */
(function (S) {
  'use strict';

  const PREFIX = 'stb:';

  S.modules = [];

  S.$ = (selector, root = document) => root.querySelector(selector);
  S.$$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  let uidCounter = 0;
  S.uid = (prefix = 'id') => {
    uidCounter += 1;
    return `${prefix}-${Date.now().toString(36)}${uidCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  };

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  S.escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ESCAPES[ch]);

  const bus = new Map();
  S.emit = (name, detail) => {
    const eventName = 'stb:' + name;
    const handlers = bus.get(eventName);
    if (handlers) handlers.forEach(fn => { try { fn(detail); } catch (error) { console.error(error); } });
    document.dispatchEvent(new CustomEvent(eventName, { detail }));
  };
  S.on = (name, handler) => {
    const eventName = 'stb:' + name;
    const wrapped = event => handler(event.detail);
    document.addEventListener(eventName, wrapped);
    return () => document.removeEventListener(eventName, wrapped);
  };

  S.debounce = (fn, wait = 300) => {
    let timer = null;
    let lastArgs = null;
    const wrapped = (...args) => {
      lastArgs = args;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const argsToUse = lastArgs;
        lastArgs = null;
        fn(...argsToUse);
      }, wait);
    };
    wrapped.cancel = () => { clearTimeout(timer); timer = null; lastArgs = null; };
    wrapped.flush = () => {
      if (timer === null) return false;
      clearTimeout(timer);
      timer = null;
      const argsToUse = lastArgs;
      lastArgs = null;
      fn(...argsToUse);
      return true;
    };
    return wrapped;
  };

  const storage = {
    prefix: PREFIX,
    getRaw(key) {
      try { return localStorage.getItem(PREFIX + key); } catch (error) { return null; }
    },
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(PREFIX + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (error) { return fallback; }
    },
    setRaw(key, raw) {
      try { localStorage.setItem(PREFIX + key, String(raw)); return true; }
      catch (error) {
        S.emit('storage-error', { key, error });
        return false;
      }
    },
    set(key, value) {
      try {
        const raw = JSON.stringify(value);
        if (raw === undefined) throw new TypeError('Значение нельзя сохранить');
        localStorage.setItem(PREFIX + key, raw);
        return true;
      } catch (error) {
        S.emit('storage-error', { key, error });
        return false;
      }
    },
    remove(key) {
      try { localStorage.removeItem(PREFIX + key); } catch (error) { /* хранилище недоступно */ }
    },
    keys() {
      try { return Object.keys(localStorage).filter(key => key.startsWith(PREFIX)); } catch (error) { return []; }
    },
    clearAll() {
      this.keys().forEach(key => { try { localStorage.removeItem(key); } catch (error) { /* ничего */ } });
    },
    available() {
      try {
        const probe = PREFIX + '__probe';
        localStorage.setItem(probe, '1');
        localStorage.removeItem(probe);
        return true;
      } catch (error) { return false; }
    }
  };
  S.storage = storage;

  const pad = number => String(number).padStart(2, '0');

  // Локальные даты: все дедлайны и экзамены считаются по часовому поясу пользователя
  S.date = {
    key(date = new Date()) {
      const value = date instanceof Date ? date : new Date(date);
      const safe = Number.isNaN(value.getTime()) ? new Date() : value;
      return `${safe.getFullYear()}-${pad(safe.getMonth() + 1)}-${pad(safe.getDate())}`;
    },
    fromKey(key) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
      if (!match) return null;
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const value = new Date(year, month - 1, day);
      if (value.getFullYear() !== year || value.getMonth() !== month - 1 || value.getDate() !== day) return null;
      return value;
    },
    startOfDay(date = new Date()) {
      const value = date instanceof Date ? new Date(date) : new Date(date);
      value.setHours(0, 0, 0, 0);
      return value;
    },
    endOfDay(date = new Date()) {
      const value = date instanceof Date ? new Date(date) : new Date(date);
      value.setHours(23, 59, 59, 999);
      return value;
    },
    addDays(date, amount) {
      const value = new Date(date);
      value.setDate(value.getDate() + amount);
      return value;
    },
    dayDiff(from, to) {
      const a = from instanceof Date ? from : new Date(from);
      const b = to instanceof Date ? to : new Date(to);
      const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
      const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
      return Math.round((utcB - utcA) / 86400000);
    }
  };
})(window.STB = window.STB || {});
