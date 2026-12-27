/* Общие UI-примитивы: иконки, уведомления, модальные окна, форматирование и Markdown */
(function (S) {
  'use strict';

  const { escapeHtml } = S;

  function icon(name, className = '') {
    const safe = String(name).replace(/[^a-z0-9-]/gi, '');
    return `<svg class="icon${className ? ' ' + className : ''}" aria-hidden="true" focusable="false"><use href="#i-${safe}"></use></svg>`;
  }
  S.icon = icon;

  S.labels = {
    status: { todo: 'Ожидает выполнения', doing: 'Выполняется', done: 'Выполнено' },
    priority: { low: 'Низкий', medium: 'Средний', high: 'Высокий' },
    mode: { work: 'Работа', short: 'Короткий перерыв', long: 'Длинный перерыв' }
  };

  function getSubject(id) {
    return S.store.data.subjects.find(subject => subject.id === id) || null;
  }

  function subjectTag(id, fallbackLabel = '') {
    const subject = getSubject(id);
    if (!subject) return fallbackLabel ? `<span class="subject-tag subject-tag--none">${escapeHtml(fallbackLabel)}</span>` : '';
    return `<span class="subject-tag" style="--subject-color:${escapeHtml(subject.color)}">${escapeHtml(subject.name)}</span>`;
  }

  S.getSubject = getSubject;
  S.subjectTag = subjectTag;

  // ---- Toast-уведомления ----

  function toastStack() {
    let stack = S.$('#toasts');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toasts';
      stack.className = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  const TOAST_ICONS = { success: 'check', error: 'alert-triangle', info: 'info' };

  function toast(message, type = 'info', duration = 3600) {
    const stack = toastStack();
    const node = document.createElement('div');
    node.className = `toast toast--${type}`;
    node.setAttribute('role', type === 'error' ? 'alert' : 'status');
    node.innerHTML = `<span class="toast-icon">${icon(TOAST_ICONS[type] || 'info')}</span><span class="toast-text"></span><button type="button" class="toast-close" aria-label="Закрыть уведомление">${icon('x')}</button>`;
    node.querySelector('.toast-text').textContent = String(message);

    let timer = null;
    const remove = () => {
      clearTimeout(timer);
      if (!node.isConnected) return;
      node.classList.add('is-leaving');
      setTimeout(() => node.remove(), 180);
    };
    const startTimer = () => { clearTimeout(timer); timer = setTimeout(remove, duration); };
    node.querySelector('.toast-close').addEventListener('click', remove);
    node.addEventListener('mouseenter', () => clearTimeout(timer));
    node.addEventListener('mouseleave', startTimer);
    stack.appendChild(node);
    while (stack.children.length > 4) stack.firstElementChild.remove();
    startTimer();
    return node;
  }

  // ---- Модальные окна ----

  let activeModal = null;
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function focusableIn(root) {
    return Array.from(root.querySelectorAll(FOCUSABLE)).filter(element => element.getClientRects().length > 0);
  }

  function openModal(options = {}) {
    if (activeModal) activeModal.close();
    const previousFocus = document.activeElement;
    const layer = document.createElement('div');
    const size = options.size === 'lg' ? ' modal--lg' : options.size === 'sm' ? ' modal--sm' : '';
    const titleId = S.uid('modal-title');
    layer.className = 'modal-layer';
    layer.innerHTML = `
      <div class="modal-backdrop" data-modal-close></div>
      <section class="modal${size}${options.className ? ' ' + escapeHtml(options.className) : ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1">
        <header class="modal-head">
          <h2 class="modal-title" id="${titleId}">${escapeHtml(options.title || '')}</h2>
          <button type="button" class="icon-btn modal-close" aria-label="Закрыть окно" data-modal-close>${icon('x')}</button>
        </header>
        <div class="modal-body"></div>
      </section>`;
    const dialog = layer.querySelector('.modal');
    const body = layer.querySelector('.modal-body');
    if (options.content instanceof Node) body.appendChild(options.content);
    else body.innerHTML = options.content || '';
    const clearFormError = event => {
      const form = event.target.closest && event.target.closest('form');
      if (!form) return;
      const error = form.querySelector('.form-error');
      if (error) error.textContent = '';
    };
    body.addEventListener('input', clearFormError);
    body.addEventListener('change', clearFormError);
    document.body.appendChild(layer);
    document.body.classList.add('modal-open');
    const app = S.$('#app');
    if (app) app.inert = true;

    let closed = false;
    function onKeydown(event) {
      if (event.key === 'Escape' && !options.persistent) {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusableIn(dialog);
      if (!items.length) { event.preventDefault(); dialog.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeydown, true);
      layer.remove();
      activeModal = null;
      document.body.classList.remove('modal-open');
      if (app) app.inert = false;
      if (previousFocus && typeof previousFocus.focus === 'function' && previousFocus.isConnected) {
        setTimeout(() => previousFocus.focus({ preventScroll: true }), 0);
      }
      if (typeof options.onClose === 'function') options.onClose();
    }
    activeModal = { close, layer, dialog, previousFocus };
    document.addEventListener('keydown', onKeydown, true);
    layer.addEventListener('click', event => {
      if (event.target.closest('[data-modal-close]') || event.target.classList.contains('modal-backdrop')) {
        event.preventDefault();
        close();
      }
    });

    if (typeof options.onMount === 'function') options.onMount(dialog, close);
    setTimeout(() => {
      if (closed) return;
      if (!dialog.contains(document.activeElement)) {
        const target = dialog.querySelector('[data-autofocus]') || dialog.querySelector('.modal-body input:not([type="hidden"]):not([disabled]), .modal-body textarea:not([disabled]), .modal-body select:not([disabled])') || dialog;
        target.focus({ preventScroll: true });
        if (target.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="range"]):not([type="file"])') && typeof target.select === 'function') {
          try { target.select(); } catch (error) { /* нет выделения */ }
        }
      }
      layer.classList.add('is-open');
    }, 0);

    return { layer, dialog, close };
  }

  function closeModal() {
    if (activeModal) activeModal.close();
  }

  function isModalOpen() {
    return Boolean(activeModal);
  }

  function confirm(options = {}) {
    return new Promise(resolve => {
      let settled = false;
      openModal({
        title: options.title || 'Подтвердите действие',
        size: 'sm',
        content: `
          <div class="confirm-copy">${options.message || ''}</div>
          <div class="modal-actions">
            <button type="button" class="btn" data-modal-close data-autofocus>${escapeHtml(options.cancelLabel || 'Отмена')}</button>
            <button type="button" class="btn ${options.danger ? 'danger-solid' : 'primary'}" data-confirm>${escapeHtml(options.confirmLabel || 'Подтвердить')}</button>
          </div>`,
        onMount(dialog, close) {
          dialog.querySelector('[data-confirm]').addEventListener('click', () => {
            settled = true;
            close();
            resolve(true);
          });
        },
        onClose() {
          if (!settled) resolve(false);
        }
      });
    });
  }

  // ---- Форматирование ----

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function plural(count, one, few, many) {
    const n = Math.abs(Number(count)) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 === 1) return one;
    if (n1 >= 2 && n1 <= 4) return few;
    return many;
  }

  function toDate(value) {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const monthShortFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'short' });
  const dayMonthFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
  const dateLongFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  const weekdayFormatter = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });

  function capitalize(value) {
    const string = String(value || '');
    return string ? string.charAt(0).toUpperCase() + string.slice(1) : '';
  }

  function time(value) {
    const date = toDate(value);
    return date ? `${pad2(date.getHours())}:${pad2(date.getMinutes())}` : '';
  }

  function dateShort(value) {
    const date = toDate(value);
    if (!date) return '';
    return `${date.getDate()} ${monthShortFormatter.format(date)}`.replace('.', '');
  }

  function dateFull(value) {
    const date = toDate(value);
    if (!date) return '';
    return `${dayMonthFormatter.format(date)} ${date.getFullYear()}`;
  }

  function dateTime(value, now = new Date()) {
    const date = toDate(value);
    if (!date) return '';
    const withYear = date.getFullYear() !== now.getFullYear();
    return `${dateShort(date)}${withYear ? ' ' + date.getFullYear() : ''}, ${time(date)}`;
  }

  function dateLong(value = new Date()) {
    const date = toDate(value);
    return date ? capitalize(dateLongFormatter.format(date)) : '';
  }

  function weekdayShort(value) {
    const date = toDate(value);
    return date ? weekdayFormatter.format(date).replace('.', '') : '';
  }

  function relative(value) {
    const date = toDate(value);
    if (!date) return '';
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff >= 0 && diff < 60000) return 'только что';
    if (diff >= 0 && diff < 3600000) {
      const minutes = Math.floor(diff / 60000);
      return `${minutes} ${plural(minutes, 'минуту', 'минуты', 'минут')} назад`;
    }
    const dayDiff = S.date.dayDiff(now, date);
    if (dayDiff === 0) return `сегодня, ${time(date)}`;
    if (dayDiff === -1) return `вчера, ${time(date)}`;
    return dateTime(date, now);
  }

  function due(iso, done = false, now = new Date()) {
    if (!iso) return { text: 'Без срока', overdue: false, tone: 'none' };
    const date = toDate(iso);
    if (!date) return { text: 'Без срока', overdue: false, tone: 'none' };
    const dayDiff = S.date.dayDiff(now, date);
    const overdue = !done && date.getTime() < now.getTime();
    let text;
    if (overdue) {
      if (dayDiff === 0) text = `Просрочено · сегодня, ${time(date)}`;
      else if (dayDiff === -1) text = `Просрочено · вчера, ${time(date)}`;
      else {
        const days = Math.abs(dayDiff);
        text = `Просрочено · ${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
      }
    } else if (dayDiff === 0) text = `Сегодня, ${time(date)}`;
    else if (dayDiff === 1) text = `Завтра, ${time(date)}`;
    else if (dayDiff === -1) text = `Вчера, ${time(date)}`;
    else text = dateTime(date, now);
    return { text, overdue, tone: overdue ? 'danger' : dayDiff === 0 || dayDiff === 1 ? 'warning' : 'neutral' };
  }

  function toLocalInput(value) {
    if (!value) return '';
    const date = toDate(value);
    if (!date) return '';
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }

  function dateInput(value) {
    const date = toDate(value);
    return date ? `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` : '';
  }

  function truncate(value, max = 120) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (text.length <= max) return text;
    return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
  }

  function plainText(source) {
    return String(source ?? '')
      .replace(/```[^\n]*\n?([\s\S]*?)```/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^>\s?/gm, '')
      .replace(/^\s*[-+*]\s+(\[[ xX]\]\s+)?/gm, '')
      .replace(/^\s*\d+[.)]\s+/gm, '')
      .replace(/[*_~|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function greeting(name = '', now = new Date()) {
    const hour = now.getHours();
    const prefix = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
    return name ? `${prefix}, ${name}!` : `${prefix}!`;
  }

  function initials(name = '') {
    const clean = String(name).trim();
    return clean ? clean.charAt(0).toUpperCase() : 'У';
  }

  S.fmt = {
    plural,
    capitalize,
    time,
    dateShort,
    dateFull,
    dateTime,
    dateLong,
    weekdayShort,
    relative,
    due,
    toLocalInput,
    dateInput,
    truncate,
    plainText,
    greeting,
    initials,
    pad2
  };

  // ---- Markdown ----

  function inlineMarkdown(text) {
    const codeSpans = [];
    let source = escapeHtml(text);
    source = source.replace(/`([^`\n]+)`/g, (match, code) => {
      const index = codeSpans.push(code) - 1;
      return `\u0000C${index}\u0000`;
    });

    source = source.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, url) => {
      const target = url.trim();
      // Внешние ссылки безопасны; внутренние hash-ссылки конфликтуют с навигацией SPA
      const allowed = /^(https?:|mailto:)/i.test(target);
      if (!allowed) return match;
      return `<a href="${target}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    source = source
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])__([^_\n]+)__(?=$|[\s).,!?:;])/g, '$1<strong>$2</strong>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1<em>$2</em>')
      .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');

    source = source.replace(/\u0000C(\d+)\u0000/g, (match, index) => `<code>${codeSpans[Number(index)] || ''}</code>`);
    return source;
  }

  function splitTableRow(line) {
    let source = line.trim();
    if (source.startsWith('|')) source = source.slice(1);
    if (source.endsWith('|')) source = source.slice(0, -1);
    return source.split('|').map(cell => cell.trim());
  }

  function tableSeparator(line) {
    if (!line || line.indexOf('|') === -1) return null;
    const cells = splitTableRow(line);
    if (!cells.length || !cells.every(cell => /^:?-{3,}:?$/.test(cell))) return null;
    return cells.map(cell => {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      return left && right ? 'center' : right ? 'right' : left ? 'left' : '';
    });
  }

  function listItemMarkdown(text) {
    const task = /^\[([ xX])\]\s+(.+)$/.exec(text);
    if (task) {
      return `<label class="md-task"><input type="checkbox" disabled ${task[1].toLowerCase() === 'x' ? 'checked' : ''}><span>${inlineMarkdown(task[2])}</span></label>`;
    }
    return inlineMarkdown(text);
  }

  function renderMarkdown(source) {
    const lines = String(source ?? '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').split('\n');
    const out = [];
    let index = 0;
    let paragraph = [];

    function flushParagraph() {
      if (!paragraph.length) return;
      out.push(`<p>${inlineMarkdown(paragraph.join('\n')).replace(/\n/g, '<br>')}</p>`);
      paragraph = [];
    }

    while (index < lines.length) {
      const line = lines[index];

      const fence = /^\s*```\s*([A-Za-z0-9_+-]*)\s*$/.exec(line);
      if (fence) {
        flushParagraph();
        const language = fence[1];
        const code = [];
        index += 1;
        while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
          code.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        out.push(`<pre><code${language ? ` class="language-${escapeHtml(language)}"` : ''}>${escapeHtml(code.join('\n'))}</code></pre>`);
        continue;
      }

      if (!line.trim()) {
        flushParagraph();
        index += 1;
        continue;
      }

      const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (heading) {
        flushParagraph();
        const level = heading[1].length;
        out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
        index += 1;
        continue;
      }

      if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
        flushParagraph();
        out.push('<hr>');
        index += 1;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        flushParagraph();
        const quote = [];
        while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
          quote.push(lines[index].replace(/^\s*>\s?/, ''));
          index += 1;
        }
        out.push(`<blockquote>${renderMarkdown(quote.join('\n'))}</blockquote>`);
        continue;
      }

      if (line.indexOf('|') !== -1 && index + 1 < lines.length) {
        const aligns = tableSeparator(lines[index + 1]);
        if (aligns) {
          flushParagraph();
          const header = splitTableRow(line);
          const rows = [];
          index += 2;
          while (index < lines.length && lines[index].trim() && lines[index].indexOf('|') !== -1) {
            rows.push(splitTableRow(lines[index]));
            index += 1;
          }
          const cell = (tag, content, column) => `<${tag}${aligns[column] ? ` style="text-align:${aligns[column]}"` : ''}>${inlineMarkdown(content || '')}</${tag}>`;
          out.push(`<div class="md-table-wrap"><table><thead><tr>${header.map((content, column) => cell('th', content, column)).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${header.map((_, column) => cell('td', row[column] || '', column)).join('')}</tr>`).join('')}</tbody></table></div>`);
          continue;
        }
      }

      const list = /^\s*([-+*]|\d+[.)])\s+(.+)$/.exec(line);
      if (list) {
        flushParagraph();
        const ordered = /^\d/.test(list[1]);
        const items = [];
        while (index < lines.length) {
          const match = /^\s*([-+*]|\d+[.)])\s+(.+)$/.exec(lines[index]);
          if (!match || /^\d/.test(match[1]) !== ordered) break;
          items.push(match[2]);
          index += 1;
        }
        out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(item => `<li>${listItemMarkdown(item)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
        continue;
      }

      paragraph.push(line);
      index += 1;
    }

    flushParagraph();
    return out.join('\n');
  }

  S.markdown = { render: renderMarkdown };

  S.ui = {
    toast,
    openModal,
    closeModal,
    isModalOpen,
    confirm
  };
})(window.STB);
