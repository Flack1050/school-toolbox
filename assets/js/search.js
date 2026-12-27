/* Глобальный поиск по разделам, заданиям, заметкам, карточкам и экзаменам */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;

  const TOOLS = [
    { view: 'dashboard', label: 'Study Hub — обзор', description: 'Дашборд, дедлайны и прогресс', icon: 'dashboard', keywords: 'главная dashboard study hub обзор прогресс панель' },
    { view: 'tasks', label: 'Домашние задания', description: 'Сроки, приоритеты и статусы', icon: 'tasks', keywords: 'задания домашка домашнее задание дедлайн сроки' },
    { view: 'notes', label: 'Заметки', description: 'Конспекты в Markdown', icon: 'notes', keywords: 'заметки конспект markdown тетрадь' },
    { view: 'flashcards', label: 'Карточки', description: 'Интервальное повторение', icon: 'cards', keywords: 'карточки flashcards повторение набор вопросы ответы' },
    { view: 'exams', label: 'Экзамены', description: 'Обратный отсчёт и темы', icon: 'exams', keywords: 'экзамены подготовка темы countdown' },
    { view: 'pomodoro', label: 'Pomodoro Timer', description: 'Таймер фокуса и перерывов', icon: 'timer', keywords: 'помодоро таймер фокус pomodoro перерыв' },
    { view: 'qr', label: 'QR Generator', description: 'Генератор QR-кодов', icon: 'qr', keywords: 'qr код генератор ссылка qr-code' },
    { view: 'converter', label: 'File Converter', description: 'PNG, JPG и WEBP', icon: 'converter', keywords: 'конвертер изображения картинки png jpg webp' },
    { view: 'calculator', label: 'Smart Calculator', description: 'Инженерный калькулятор', icon: 'calculator', keywords: 'калькулятор вычисления математика calculator' },
    { view: 'settings', label: 'Настройки', description: 'Темы, предметы, резервные копии', icon: 'settings', keywords: 'настройки тема оформление резервная копия экспорт импорт предметы категории' }
  ];

  const state = {
    open: false,
    activeIndex: -1,
    flat: [],
    previousFocus: null
  };

  function normalize(value) {
    return String(value ?? '').toLocaleLowerCase('ru');
  }

  function scoreFields(fields, query, tokens) {
    const texts = fields.map(normalize).filter(Boolean);
    if (!texts.length) return 0;
    let total = 0;
    for (const token of tokens) {
      let best = 0;
      for (const text of texts) {
        if (text === token) best = Math.max(best, 5);
        else if (text.startsWith(token)) best = Math.max(best, 4);
        else if (text.includes(token)) best = Math.max(best, 2);
      }
      if (!best) return 0;
      total += best;
    }
    if (texts.some(text => text.includes(query))) total += 1;
    return total;
  }

  function subjectName(id) {
    const subject = S.getSubject(id);
    return subject ? subject.name : '';
  }

  function flattenGroups(groups) {
    const flat = [];
    groups.forEach(group => {
      group.items.forEach(item => {
        item.index = flat.length;
        flat.push(item);
      });
    });
    return flat;
  }

  function buildToolItems(query, tokens, emptyQuery) {
    const scored = TOOLS.map((tool, index) => ({
      tool,
      index,
      score: emptyQuery ? 1 : scoreFields([tool.label, tool.description, tool.keywords], query, tokens)
    })).filter(item => item.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);
    return scored.map(({ tool }) => ({
      group: 'Разделы',
      typeLabel: 'Раздел',
      icon: tool.icon,
      title: tool.label,
      meta: tool.description,
      action: { view: tool.view }
    }));
  }

  function buildTaskItems(query, tokens) {
    return store.data.tasks.map(task => ({
      task,
      score: scoreFields([task.title, task.description, subjectName(task.subjectId)], query, tokens)
    })).filter(item => item.score > 0).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (!a.task.due && !b.task.due) return new Date(b.task.createdAt) - new Date(a.task.createdAt);
      if (!a.task.due) return 1;
      if (!b.task.due) return -1;
      return new Date(a.task.due) - new Date(b.task.due);
    }).slice(0, 5).map(({ task }) => {
      const dueText = task.due ? S.fmt.due(task.due, task.status === 'done').text : '';
      const meta = [subjectName(task.subjectId), S.labels.status[task.status], dueText].filter(Boolean).join(' · ');
      return {
        group: 'Задания',
        typeLabel: 'Задание',
        icon: 'tasks',
        title: task.title,
        meta,
        action: { view: 'tasks', param: task.id }
      };
    });
  }

  function buildNoteItems(query, tokens) {
    return store.data.notes.map(note => ({
      note,
      score: scoreFields([note.title, note.content, note.category, subjectName(note.subjectId)], query, tokens)
    })).filter(item => item.score > 0).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.note.updatedAt) - new Date(a.note.updatedAt);
    }).slice(0, 5).map(({ note }) => {
      const snippet = S.fmt.truncate(S.fmt.plainText(note.content), 110);
      const metaParts = [subjectName(note.subjectId), note.category, snippet || 'Пустая заметка'].filter(Boolean);
      return {
        group: 'Заметки',
        typeLabel: 'Заметка',
        icon: 'notes',
        title: note.title || 'Без названия',
        meta: metaParts.join(' · '),
        action: { view: 'notes', param: note.id }
      };
    });
  }

  function buildDeckItems(query, tokens) {
    return store.data.decks.map(deck => {
      const cardTexts = deck.cards.slice(0, 200).flatMap(card => [card.front, card.back]);
      return {
        deck,
        score: scoreFields([deck.title, deck.description, subjectName(deck.subjectId), ...cardTexts], query, tokens)
      };
    }).filter(item => item.score > 0).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return new Date(b.deck.updatedAt) - new Date(a.deck.updatedAt);
    }).slice(0, 4).map(({ deck }) => {
      const progress = S.srs.progress(deck.cards, Date.now());
      const metaParts = [
        subjectName(deck.subjectId),
        `${progress.total} ${S.fmt.plural(progress.total, 'карточка', 'карточки', 'карточек')}`,
        progress.due ? `${progress.due} к повторению` : null
      ].filter(Boolean);
      return {
        group: 'Наборы карточек',
        typeLabel: 'Набор',
        icon: 'cards',
        title: deck.title,
        meta: metaParts.join(' · '),
        action: { view: 'flashcards', param: deck.id }
      };
    });
  }

  function buildExamItems(query, tokens) {
    return store.data.exams.map(exam => ({
      exam,
      score: scoreFields([exam.title, subjectName(exam.subjectId), ...exam.topics.map(topic => topic.title)], query, tokens)
    })).filter(item => item.score > 0).sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.exam.date.localeCompare(b.exam.date);
    }).slice(0, 4).map(({ exam }) => {
      const date = S.date.fromKey(exam.date);
      const total = exam.topics.length;
      const done = exam.topics.filter(topic => topic.done).length;
      const meta = [
        subjectName(exam.subjectId),
        date ? S.fmt.dateFull(date) : '',
        total ? `${done} из ${total} тем` : null
      ].filter(Boolean).join(' · ');
      return {
        group: 'Экзамены',
        typeLabel: 'Экзамен',
        icon: 'exams',
        title: exam.title,
        meta,
        action: { view: 'exams', param: exam.id }
      };
    });
  }

  function buildResults(rawQuery) {
    const query = normalize(rawQuery.trim());
    const tokens = query.split(/\s+/).filter(Boolean);
    const emptyQuery = !tokens.length;
    const groups = [];
    const pushGroup = (label, items) => {
      if (items.length) groups.push({ label, items });
    };

    if (emptyQuery) {
      pushGroup('Разделы', buildToolItems(query, tokens, true));
    } else {
      pushGroup('Разделы', buildToolItems(query, tokens, false));
      pushGroup('Задания', buildTaskItems(query, tokens));
      pushGroup('Заметки', buildNoteItems(query, tokens));
      pushGroup('Наборы карточек', buildDeckItems(query, tokens));
      pushGroup('Экзамены', buildExamItems(query, tokens));
    }
    return { query, groups, flat: flattenGroups(groups) };
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function highlight(text, query) {
    const safe = escapeHtml(text);
    if (!query) return safe;
    try {
      const safeQuery = escapeHtml(query);
      return safe.replace(new RegExp(escapeRegExp(safeQuery), 'gi'), match => `<mark>${match}</mark>`);
    } catch (error) {
      return safe;
    }
  }

  function renderEmpty(query) {
    const results = $('#commandResults');
    results.innerHTML = `
      <div class="command-empty">
        <div class="empty-icon">${S.icon('search')}</div>
        <strong>Ничего не найдено</strong>
        <span>${query ? `По запросу «${escapeHtml(query)}» нет совпадений.` : 'Начните вводить запрос.'} Попробуйте изменить формулировку или открыть нужный раздел.</span>
      </div>`;
    $('#commandInput').setAttribute('aria-activedescendant', '');
    state.activeIndex = -1;
  }

  function renderResults(rawQuery) {
    const results = $('#commandResults');
    const input = $('#commandInput');
    const { query, groups, flat } = buildResults(rawQuery);
    state.flat = flat;
    if (!flat.length) {
      renderEmpty(query);
      return;
    }
    results.innerHTML = groups.map((group, groupIndex) => `
      <div class="command-group" role="group" aria-labelledby="command-group-${groupIndex}">
        <div class="command-group-title" id="command-group-${groupIndex}">${escapeHtml(group.label)}</div>
        ${group.items.map(item => `
          <button type="button" class="command-item" id="command-option-${item.index}" data-command-index="${item.index}" role="option" aria-selected="false" tabindex="-1">
            <span class="command-item-icon">${S.icon(item.icon)}</span>
            <span class="command-item-body">
              <span class="command-item-title">${highlight(item.title, query)}</span>
              <span class="command-item-meta">${escapeHtml(item.meta)}</span>
            </span>
            <span class="command-item-type">${escapeHtml(item.typeLabel)}</span>
          </button>`).join('')}
      </div>`).join('');
    state.activeIndex = -1;
    setActive(0, false);
    input.setAttribute('aria-activedescendant', state.activeIndex >= 0 ? `command-option-${state.activeIndex}` : '');
  }

  function setActive(index, scroll = true) {
    if (!state.flat.length) {
      state.activeIndex = -1;
      return;
    }
    const length = state.flat.length;
    const next = ((index % length) + length) % length;
    state.activeIndex = next;
    S.$$('#commandResults [data-command-index]').forEach(button => {
      const active = Number(button.dataset.commandIndex) === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const input = $('#commandInput');
    if (input) input.setAttribute('aria-activedescendant', `command-option-${next}`);
    if (scroll) {
      const active = document.getElementById(`command-option-${next}`);
      if (active) active.scrollIntoView({ block: 'nearest' });
    }
  }

  function close() {
    if (!state.open) return;
    const layer = $('#commandLayer');
    const input = $('#commandInput');
    state.open = false;
    layer.hidden = true;
    document.body.classList.remove('command-open');
    const app = $('#app');
    if (app) app.inert = false;
    if (input) {
      input.value = '';
      input.setAttribute('aria-activedescendant', '');
    }
    const results = $('#commandResults');
    if (results) results.innerHTML = '';
    state.flat = [];
    state.activeIndex = -1;
    if (state.previousFocus && state.previousFocus.isConnected) {
      state.previousFocus.focus({ preventScroll: true });
    }
    state.previousFocus = null;
  }

  function open() {
    if (state.open) {
      const existingInput = $('#commandInput');
      if (existingInput) existingInput.focus();
      return;
    }
    if (S.ui.isModalOpen()) return;
    if (S.notifications && typeof S.notifications.close === 'function') S.notifications.close();
    if (S.shell && typeof S.shell.closeSidebar === 'function') S.shell.closeSidebar();
    const layer = $('#commandLayer');
    const input = $('#commandInput');
    state.open = true;
    state.previousFocus = document.activeElement;
    layer.hidden = false;
    document.body.classList.add('command-open');
    const app = $('#app');
    if (app) app.inert = true;
    input.value = '';
    renderResults('');
    input.focus({ preventScroll: true });
    setTimeout(() => {
      if (!state.open) return;
      input.focus();
      input.select();
    }, 0);
  }

  function selectIndex(index) {
    const item = state.flat[index];
    if (!item) return;
    const action = item.action;
    close();
    if (action && action.view) S.go(action.view, action.param);
  }

  function isEditableTarget(target) {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function bindEvents() {
    const layer = $('#commandLayer');
    const input = $('#commandInput');
    const results = $('#commandResults');
    const searchBtn = $('#searchBtn');
    if (!layer || !input || !results || !searchBtn) return;

    searchBtn.addEventListener('click', open);
    layer.addEventListener('click', event => {
      if (event.target.closest('[data-command-close]')) {
        event.preventDefault();
        close();
      }
    });
    results.addEventListener('click', event => {
      const option = event.target.closest('[data-command-index]');
      if (!option) return;
      selectIndex(Number(option.dataset.commandIndex));
    });
    results.addEventListener('mousemove', event => {
      const option = event.target.closest('[data-command-index]');
      if (!option) return;
      const index = Number(option.dataset.commandIndex);
      if (index !== state.activeIndex) setActive(index, false);
    });
    input.addEventListener('input', () => {
      renderResults(input.value);
    });
    layer.addEventListener('keydown', event => {
      if (!state.open) return;
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive(state.activeIndex + 1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive(state.activeIndex - 1);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (state.activeIndex >= 0) selectIndex(state.activeIndex);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        input.focus();
      }
    });

    document.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.defaultPrevented) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && !event.altKey && event.key.toLowerCase() === 'k') {
        if (S.ui.isModalOpen()) return;
        event.preventDefault();
        open();
        return;
      }
      if (event.key === '/' && !mod && !event.altKey && !state.open) {
        if (S.ui.isModalOpen() || isEditableTarget(event.target)) return;
        event.preventDefault();
        open();
      }
    });

    const shortcut = $('#searchShortcut');
    if (shortcut) {
      const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
      shortcut.textContent = /mac/i.test(platform) ? '⌘ K' : 'Ctrl K';
    }
    searchBtn.setAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  }

  S.modules.push(() => {
    bindEvents();
    S.search = { open, close };
  });
})(window.STB);
