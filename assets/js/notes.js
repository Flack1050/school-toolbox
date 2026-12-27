/* Notes: редактор конспектов с Markdown, поиском, фильтрами и автосохранением */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;
  const SAVE_DELAY = 600;

  const state = {
    selectedId: null,
    query: '',
    subject: '',
    category: '',
    mode: 'edit',
    mobileEditor: false,
    draft: null,
    dirty: false,
    saveStatus: 'saved',
    lastUpdatedAt: null
  };

  let saveTimer = null;
  let suppressEvents = 0;

  function noteById(id) {
    return store.data.notes.find(note => note.id === id) || null;
  }

  function sortedNotes() {
    return store.data.notes.slice().sort((a, b) => {
      const byUpdated = new Date(b.updatedAt) - new Date(a.updatedAt);
      if (byUpdated !== 0) return byUpdated;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  function subjectOptions(selected = '') {
    const options = ['<option value="">Без предмета</option>'];
    store.data.subjects.forEach(subject => {
      options.push(`<option value="${escapeHtml(subject.id)}"${subject.id === selected ? ' selected' : ''}>${escapeHtml(subject.name)}</option>`);
    });
    return options.join('');
  }

  function categoryOptions(selected = '') {
    const options = ['<option value="">Без категории</option>'];
    const names = store.data.noteCategories.slice();
    if (selected && !names.includes(selected)) names.push(selected);
    names.forEach(category => {
      options.push(`<option value="${escapeHtml(category)}"${category === selected ? ' selected' : ''}>${escapeHtml(category)}</option>`);
    });
    return options.join('');
  }

  function matchesFilters(note, query) {
    if (state.subject === '__none__') {
      if (note.subjectId) return false;
    } else if (state.subject && note.subjectId !== state.subject) {
      return false;
    }
    if (state.category === '__none__') {
      if (note.category) return false;
    } else if (state.category && note.category !== state.category) {
      return false;
    }
    if (!query) return true;
    const subject = store.data.subjects.find(item => item.id === note.subjectId);
    const haystack = [note.title, note.content, note.category, subject ? subject.name : ''].join(' ').toLocaleLowerCase('ru');
    return haystack.includes(query);
  }

  function visibleNotes() {
    const query = state.query.trim().toLocaleLowerCase('ru');
    return sortedNotes().filter(note => matchesFilters(note, query));
  }

  function refreshFilters() {
    const subjectIds = new Set(store.data.subjects.map(subject => subject.id));
    if (state.subject && state.subject !== '__none__' && !subjectIds.has(state.subject)) state.subject = '';
    const categories = new Set(store.data.noteCategories);
    if (state.category && state.category !== '__none__' && !categories.has(state.category)) state.category = '';

    const subjectSelect = $('#noteSubjectFilter');
    if (subjectSelect) {
      subjectSelect.innerHTML = '<option value="">Все предметы</option><option value="__none__">Без предмета</option>' + store.data.subjects.map(subject => `<option value="${escapeHtml(subject.id)}">${escapeHtml(subject.name)}</option>`).join('');
      subjectSelect.value = state.subject;
    }
    const categorySelect = $('#noteCategoryFilter');
    if (categorySelect) {
      categorySelect.innerHTML = '<option value="">Все категории</option><option value="__none__">Без категории</option>' + store.data.noteCategories.map(category => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('');
      categorySelect.value = state.category;
    }
  }

  function renderList() {
    const list = $('#noteList');
    const count = $('#notesCount');
    if (!list) return;
    const all = sortedNotes();
    const visible = visibleNotes();
    const total = all.length;

    if (count) {
      if (!total) count.textContent = '0 заметок';
      else if (visible.length !== total) count.textContent = `${visible.length} из ${total}`;
      else count.textContent = `${total} ${S.fmt.plural(total, 'заметка', 'заметки', 'заметок')}`;
    }

    if (!total) {
      list.innerHTML = `
        <div class="empty-state empty-state--compact">
          <div class="empty-icon">${S.icon('notes')}</div>
          <p class="empty-title">Пока нет заметок</p>
          <p>Создайте первый конспект: заголовки, списки, ссылки и формулы в Markdown сохранятся автоматически.</p>
          <button type="button" class="btn" data-notes-action="create">${S.icon('plus')}Создать заметку</button>
        </div>`;
      return;
    }
    if (!visible.length) {
      list.innerHTML = `
        <div class="empty-state empty-state--compact">
          <div class="empty-icon">${S.icon('search')}</div>
          <p class="empty-title">Ничего не найдено</p>
          <p>Измените поисковый запрос или сбросьте фильтры.</p>
          <button type="button" class="btn" data-notes-action="reset-filters">${S.icon('rotate')}Сбросить фильтры</button>
        </div>`;
      return;
    }

    list.innerHTML = visible.map(note => {
      const title = note.title || 'Без названия';
      const excerpt = S.fmt.plainText(note.content) || 'Пустая заметка';
      const category = note.category ? `<span class="badge">${escapeHtml(note.category)}</span>` : '';
      const active = note.id === state.selectedId ? ' active' : '';
      return `
        <button type="button" class="note-item${active}" data-note-id="${escapeHtml(note.id)}">
          <span class="note-item-title">${escapeHtml(title)}</span>
          <span class="note-item-excerpt">${escapeHtml(excerpt)}</span>
          <span class="note-item-meta">
            ${S.subjectTag(note.subjectId, 'Без предмета')}
            ${category}
            <span class="note-item-date">${escapeHtml(S.fmt.relative(note.updatedAt))}</span>
          </span>
        </button>`;
    }).join('');
  }

  function updateShell() {
    const shell = $('#notesShell');
    if (!shell) return;
    shell.classList.toggle('mobile-editor', Boolean(state.mobileEditor && state.selectedId));
  }

  function emptyEditorMarkup() {
    const hasNotes = store.data.notes.length > 0;
    return `
      <div class="notes-empty">
        <div class="empty-icon">${S.icon(hasNotes ? 'notes' : 'plus')}</div>
        <h2>${hasNotes ? 'Выберите заметку' : 'Первая заметка'}</h2>
        <p>${hasNotes
          ? 'Откройте заметку из списка или создайте новую. Конспект сохраняется автоматически, пока вы пишете.'
          : 'Начните с конспекта, плана или списка правил. Поддерживается Markdown: заголовки, списки, цитаты, таблицы и код.'}</p>
        <button type="button" class="btn primary" data-notes-action="create">${S.icon('plus')}Создать заметку</button>
      </div>`;
  }

  function renderEmptyEditor() {
    const pane = $('#noteEditorPane');
    if (pane) pane.innerHTML = emptyEditorMarkup();
  }

  function saveStateClass(status) {
    if (status === 'saving') return 'save-state is-saving';
    if (status === 'error') return 'save-state is-error';
    return 'save-state is-saved';
  }

  function saveStateText(status) {
    if (status === 'saving') return 'Сохранение…';
    if (status === 'error') return 'Ошибка сохранения';
    return 'Сохранено';
  }

  function applySaveStatus(status) {
    state.saveStatus = status;
    const element = $('#noteSaveState');
    if (!element) return;
    element.className = saveStateClass(status);
    element.textContent = saveStateText(status);
  }

  function updatedLabel(note) {
    return note ? `Обновлено ${S.fmt.relative(note.updatedAt || note.createdAt)}` : '';
  }

  function wordCount(content) {
    const matches = String(content || '').match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu);
    return matches ? matches.length : 0;
  }

  function updateCounts() {
    const counter = $('#noteCounts');
    if (!counter || !state.draft) return;
    const words = wordCount(state.draft.content);
    const chars = state.draft.content.length;
    counter.textContent = `${words} ${S.fmt.plural(words, 'слово', 'слова', 'слов')} · ${chars} ${S.fmt.plural(chars, 'символ', 'символа', 'символов')}`;
  }

  function updateUpdatedLabel() {
    const element = $('#noteUpdated');
    if (!element) return;
    const note = state.selectedId ? noteById(state.selectedId) : null;
    element.textContent = updatedLabel(note);
  }

  function previewMarkup(content) {
    if (!String(content || '').trim()) {
      return '<p class="field-hint">Начните писать — здесь появится предпросмотр Markdown.</p>';
    }
    return S.markdown.render(content);
  }

  function modeButtonsMarkup() {
    return `
      <div class="segmented note-mode" role="group" aria-label="Режим редактора">
        <button type="button" class="${state.mode === 'edit' ? 'active' : ''}" data-note-mode="edit" aria-pressed="${state.mode === 'edit'}">${S.icon('edit')}Редактор</button>
        <button type="button" class="${state.mode === 'preview' ? 'active' : ''}" data-note-mode="preview" aria-pressed="${state.mode === 'preview'}">${S.icon('eye')}Предпросмотр</button>
      </div>`;
  }

  function editorMarkup(note) {
    const draft = state.draft || { title: note.title, content: note.content, subjectId: note.subjectId, category: note.category };
    const editing = state.mode === 'edit';
    const markdownTools = [
      ['bold', 'bold', 'Жирный текст (**текст**)', 'Сделать текст жирным'],
      ['italic', 'italic', 'Курсив (*текст*)', 'Сделать текст курсивом'],
      ['heading', 'heading', 'Заголовок (##)', 'Добавить заголовок'],
      ['list', 'list', 'Список (- пункт)', 'Добавить список'],
      ['quote', 'quote', 'Цитата (>)', 'Добавить цитату'],
      ['code', 'code', 'Код', 'Вставить код'],
      ['link', 'link', 'Ссылка', 'Вставить ссылку']
    ].map(([action, iconName, title, label]) => `<button type="button" class="md-tool" data-md-action="${action}" title="${title}" aria-label="${label}">${S.icon(iconName)}</button>`).join('');

    return `
      <div class="note-editor">
        <div class="note-editor-head">
          <button type="button" class="icon-btn note-back" id="noteBackBtn" aria-label="Назад к списку заметок" title="К списку заметок">${S.icon('arrow-left')}</button>
          <input type="text" class="note-title-input" id="noteTitle" maxlength="200" placeholder="Заголовок заметки" aria-label="Заголовок заметки" autocomplete="off" value="${escapeHtml(draft.title)}">
          <div class="note-head-actions">
            <span class="${saveStateClass(state.saveStatus)}" id="noteSaveState" aria-live="polite">${escapeHtml(saveStateText(state.saveStatus))}</span>
            <button type="button" class="icon-btn" id="noteDeleteBtn" aria-label="Удалить заметку" title="Удалить заметку">${S.icon('trash')}</button>
          </div>
        </div>
        <div class="note-meta-row">
          <div class="note-meta-select">
            <label for="noteSubject">Предмет</label>
            <select id="noteSubject" aria-label="Предмет заметки">${subjectOptions(draft.subjectId)}</select>
          </div>
          <div class="note-meta-select">
            <label for="noteCategory">Категория</label>
            <select id="noteCategory" aria-label="Категория заметки">${categoryOptions(draft.category)}</select>
          </div>
          <span class="note-updated" id="noteUpdated">${escapeHtml(updatedLabel(note))}</span>
        </div>
        <div class="note-toolbar">
          <div class="markdown-tools" role="group" aria-label="Форматирование Markdown">${markdownTools}</div>
          ${modeButtonsMarkup()}
        </div>
        <div class="note-canvas">
          <textarea class="note-content" id="noteContent" maxlength="250000" spellcheck="true" aria-label="Текст заметки" placeholder="Пишите конспект в Markdown…"${editing ? '' : ' hidden'}>${escapeHtml(draft.content)}</textarea>
          <div class="markdown-body note-preview" id="notePreview"${editing ? ' hidden' : ''}>${editing ? '' : previewMarkup(draft.content)}</div>
        </div>
        <div class="note-footer">
          <span id="noteCounts"></span>
          <span class="note-hint">Markdown: **жирный**, *курсив*, # заголовок, - список</span>
        </div>
      </div>`;
  }

  function renderEditor(options = {}) {
    const pane = $('#noteEditorPane');
    if (!pane) return;
    const note = state.selectedId ? noteById(state.selectedId) : null;
    if (!note) {
      renderEmptyEditor();
      updateShell();
      return;
    }
    if (!state.draft) state.draft = draftFrom(note);
    pane.innerHTML = editorMarkup(note);
    updateCounts();
    if (options.focusTitle) {
      const title = $('#noteTitle');
      if (title) { title.focus(); title.select(); }
    }
    updateShell();
  }

  function draftFrom(note) {
    return { title: note.title, content: note.content, subjectId: note.subjectId, category: note.category };
  }

  function updateRouteParam(id) {
    if (S.currentView !== 'notes') return;
    const target = '#notes' + (id ? '/' + encodeURIComponent(id) : '');
    if (location.hash !== target) history.replaceState(null, '', target);
    S.currentParam = id || null;
  }

  function clearSaveTimer() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  }

  function markDirty() {
    if (!state.selectedId || !state.draft) return;
    state.dirty = true;
    applySaveStatus('saving');
    updateCounts();
    clearSaveTimer();
    saveTimer = setTimeout(() => { saveTimer = null; flushSave(); }, SAVE_DELAY);
  }

  function flushSave() {
    clearSaveTimer();
    if (!state.selectedId || !state.draft || !state.dirty) return true;
    const id = state.selectedId;
    const note = noteById(id);
    if (!note) {
      state.dirty = false;
      applySaveStatus('saved');
      return true;
    }
    const payload = {
      title: state.draft.title,
      content: state.draft.content,
      subjectId: state.draft.subjectId,
      category: state.draft.category
    };
    suppressEvents += 1;
    try {
      const saved = store.updateNote(id, payload);
      state.dirty = false;
      state.lastUpdatedAt = saved.updatedAt;
      const ok = store.lastSaveOk;
      applySaveStatus(ok ? 'saved' : 'error');
      if (!ok) state.dirty = true;
      renderList();
      updateUpdatedLabel();
      return ok;
    } catch (error) {
      applySaveStatus('error');
      state.dirty = true;
      S.ui.toast(error.message || 'Не удалось сохранить заметку.', 'error');
      return false;
    } finally {
      suppressEvents -= 1;
    }
  }

  function setMode(mode) {
    if (!state.selectedId) return;
    state.mode = mode === 'preview' ? 'preview' : 'edit';
    const content = $('#noteContent');
    const preview = $('#notePreview');
    if (!content || !preview) return;
    const editing = state.mode === 'edit';
    content.hidden = !editing;
    preview.hidden = editing;
    if (!editing) preview.innerHTML = previewMarkup(state.draft ? state.draft.content : '');
    else content.focus();
    S.$$('[data-note-mode]').forEach(button => {
      const active = button.dataset.noteMode === state.mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function openNote(id, options = {}) {
    const note = noteById(id);
    if (!note) {
      if (options.fromRoute) {
        S.ui.toast('Заметка не найдена — возможно, она была удалена.', 'error');
        if (state.selectedId) flushSave();
        state.selectedId = null;
        state.draft = null;
        state.dirty = false;
        state.mobileEditor = false;
        state.mode = 'edit';
        updateRouteParam(null);
        renderList();
        renderEmptyEditor();
        updateShell();
      }
      return false;
    }
    if (state.selectedId === id) {
      if (!state.dirty) {
        state.draft = draftFrom(note);
        state.saveStatus = 'saved';
        renderEditor();
      }
      state.mobileEditor = true;
      if (!options.fromRoute) updateRouteParam(id);
      updateShell();
      renderList();
      if (options.focusTitle) {
        const title = $('#noteTitle');
        if (title) { title.focus(); title.select(); }
      }
      return true;
    }
    if (state.selectedId) flushSave();
    state.selectedId = id;
    state.draft = draftFrom(note);
    state.dirty = false;
    state.saveStatus = 'saved';
    state.mode = 'edit';
    state.mobileEditor = true;
    state.lastUpdatedAt = note.updatedAt;
    if (!options.fromRoute) updateRouteParam(id);
    renderList();
    renderEditor({ focusTitle: Boolean(options.focusTitle) });
    updateShell();
    return true;
  }

  function createNote() {
    if (state.selectedId) flushSave();
    const subjectId = state.subject && state.subject !== '__none__' && store.data.subjects.some(subject => subject.id === state.subject) ? state.subject : '';
    const category = state.category && state.category !== '__none__' && store.data.noteCategories.includes(state.category) ? state.category : '';
    let note;
    suppressEvents += 1;
    try {
      note = store.createNote({ title: '', content: '', subjectId, category });
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось создать заметку.', 'error');
      return null;
    } finally {
      suppressEvents -= 1;
    }
    if (state.query) {
      state.query = '';
      const search = $('#noteSearch');
      if (search) search.value = '';
    }
    state.selectedId = note.id;
    state.draft = draftFrom(note);
    state.dirty = false;
    state.saveStatus = 'saved';
    state.mode = 'edit';
    state.mobileEditor = true;
    state.lastUpdatedAt = note.updatedAt;
    updateRouteParam(note.id);
    renderList();
    renderEditor({ focusTitle: true });
    updateShell();
    return note;
  }

  async function deleteSelectedNote() {
    if (!state.selectedId) return;
    flushSave();
    const note = noteById(state.selectedId);
    if (!note) return;
    const title = note.title || 'Без названия';
    const confirmed = await S.ui.confirm({
      title: 'Удалить заметку?',
      message: `<p>Заметка <strong>${escapeHtml(title)}</strong> будет удалена. Это действие нельзя отменить.</p>`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed || !noteById(state.selectedId)) return;
    const next = visibleNotes().find(item => item.id !== state.selectedId) || null;
    clearSaveTimer();
    suppressEvents += 1;
    try {
      store.deleteNote(state.selectedId);
    } catch (error) {
      suppressEvents -= 1;
      S.ui.toast(error.message || 'Не удалось удалить заметку.', 'error');
      return;
    }
    suppressEvents -= 1;
    state.selectedId = next ? next.id : null;
    state.draft = next ? draftFrom(next) : null;
    state.dirty = false;
    state.saveStatus = 'saved';
    state.mode = 'edit';
    state.mobileEditor = false;
    updateRouteParam(state.selectedId);
    renderList();
    if (next) renderEditor();
    else renderEmptyEditor();
    updateShell();
    S.ui.toast('Заметка удалена', 'success', 2400);
  }

  function resetFilters() {
    state.query = '';
    state.subject = '';
    state.category = '';
    const search = $('#noteSearch');
    if (search) search.value = '';
    refreshFilters();
    renderList();
  }

  function focusLineBlock(action) {
    const textarea = $('#noteContent');
    if (!textarea || !state.draft) return;
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split('\n');

    let newBlock;
    if (action === 'heading') {
      const line = lines[0] || '';
      const without = line.replace(/^#{1,6}\s+/, '');
      const matchesH2 = /^##\s+/.test(line);
      newBlock = (matchesH2 ? without : '## ' + without) + (lines.length > 1 ? '\n' + lines.slice(1).join('\n') : '');
    } else if (action === 'list') {
      const allPrefixed = lines.every(line => !line.trim() || /^\s*[-+*]\s+/.test(line));
      newBlock = lines.map(line => {
        if (!line.trim()) return line;
        return allPrefixed ? line.replace(/^\s*[-+*]\s+/, '') : line.replace(/^\s*[-+*]\s+/, '').replace(/^(\s*)/, '$1- ');
      }).join('\n');
    } else if (action === 'quote') {
      const allPrefixed = lines.every(line => !line.trim() || /^\s*>\s?/.test(line));
      newBlock = lines.map(line => {
        if (!line.trim()) return line;
        return allPrefixed ? line.replace(/^\s*>\s?/, '') : line.replace(/^(\s*)/, '$1> ');
      }).join('\n');
    } else {
      newBlock = block;
    }

    textarea.focus();
    textarea.setRangeText(newBlock, lineStart, lineEnd, 'end');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function insertWrapped(before, after, placeholder = '') {
    const textarea = $('#noteContent');
    if (!textarea) return;
    const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const inner = selected || placeholder;
    const insert = before + inner + after;
    textarea.focus();
    textarea.setRangeText(insert, start, end, 'end');
    if (selected) {
      textarea.setSelectionRange(start + before.length, start + before.length + inner.length);
    } else {
      textarea.setSelectionRange(start + before.length, start + before.length + inner.length);
    }
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function applyMarkdown(action) {
    if (!state.draft) return;
    if (state.mode === 'preview') setMode('edit');
    const textarea = $('#noteContent');
    if (!textarea) return;
    if (action === 'bold') {
      insertWrapped('**', '**', 'жирный текст');
    } else if (action === 'italic') {
      insertWrapped('*', '*', 'курсив');
    } else if (action === 'code') {
      const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
      if (selected.includes('\n')) insertWrapped('```\n', '\n```', 'код');
      else insertWrapped('`', '`', 'код');
    } else if (action === 'link') {
      const selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd) || 'текст';
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const url = 'https://';
      const insert = `[${selected}](${url})`;
      textarea.focus();
      textarea.setRangeText(insert, start, end, 'end');
      const urlStart = start + selected.length + 3;
      textarea.setSelectionRange(urlStart, urlStart + url.length);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (action === 'heading' || action === 'list' || action === 'quote') {
      focusLineBlock(action);
    }
  }

  function syncExternalChanges() {
    if (!state.selectedId) {
      refreshFilters();
      renderList();
      renderEmptyEditor();
      updateShell();
      return;
    }
    const note = noteById(state.selectedId);
    if (!note) {
      state.selectedId = null;
      state.draft = null;
      state.dirty = false;
      state.mobileEditor = false;
      refreshFilters();
      renderList();
      renderEmptyEditor();
      updateRouteParam(null);
      updateShell();
      return;
    }
    if (!state.draft) state.draft = draftFrom(note);
    if (!state.dirty) {
      state.draft = draftFrom(note);
      refreshFilters();
      renderList();
      renderEditor();
      return;
    }
    state.draft.subjectId = note.subjectId;
    state.draft.category = note.category;
    refreshFilters();
    const subjectSelect = $('#noteSubject');
    const categorySelect = $('#noteCategory');
    if (subjectSelect) {
      subjectSelect.innerHTML = subjectOptions(state.draft.subjectId);
      subjectSelect.value = state.draft.subjectId;
    }
    if (categorySelect) {
      categorySelect.innerHTML = categoryOptions(state.draft.category);
      categorySelect.value = state.draft.category;
    }
    renderList();
  }

  function bindEvents() {
    $('#noteNewBtn').addEventListener('click', createNote);

    const search = $('#noteSearch');
    search.addEventListener('input', () => {
      state.query = search.value;
      renderList();
    });
    $('#noteSubjectFilter').addEventListener('change', event => {
      state.subject = event.target.value;
      renderList();
    });
    $('#noteCategoryFilter').addEventListener('change', event => {
      state.category = event.target.value;
      renderList();
    });

    const list = $('#noteList');
    list.addEventListener('click', event => {
      const action = event.target.closest('[data-notes-action]');
      if (action) {
        event.preventDefault();
        if (action.dataset.notesAction === 'create') createNote();
        else if (action.dataset.notesAction === 'reset-filters') resetFilters();
        return;
      }
      const item = event.target.closest('[data-note-id]');
      if (item) openNote(item.dataset.noteId);
    });

    const pane = $('#noteEditorPane');
    pane.addEventListener('click', event => {
      const emptyAction = event.target.closest('[data-notes-action]');
      if (emptyAction) {
        event.preventDefault();
        if (emptyAction.dataset.notesAction === 'create') createNote();
        else if (emptyAction.dataset.notesAction === 'reset-filters') resetFilters();
        return;
      }
      const mdAction = event.target.closest('[data-md-action]');
      if (mdAction) {
        event.preventDefault();
        applyMarkdown(mdAction.dataset.mdAction);
        return;
      }
      const mode = event.target.closest('[data-note-mode]');
      if (mode) {
        event.preventDefault();
        setMode(mode.dataset.noteMode);
        return;
      }
      if (event.target.closest('#noteDeleteBtn')) {
        event.preventDefault();
        deleteSelectedNote();
        return;
      }
      if (event.target.closest('#noteBackBtn')) {
        event.preventDefault();
        flushSave();
        state.mobileEditor = false;
        updateRouteParam(null);
        updateShell();
      }
    });

    pane.addEventListener('input', event => {
      if (!state.draft) return;
      if (event.target.id === 'noteTitle') {
        state.draft.title = event.target.value;
        markDirty();
      } else if (event.target.id === 'noteContent') {
        state.draft.content = event.target.value;
        markDirty();
        updateCounts();
      }
    });

    pane.addEventListener('change', event => {
      if (!state.draft) return;
      if (event.target.id === 'noteSubject') {
        state.draft.subjectId = event.target.value;
        markDirty();
      } else if (event.target.id === 'noteCategory') {
        state.draft.category = event.target.value;
        markDirty();
      }
    });

    pane.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (flushSave()) {
          applySaveStatus('saved');
          S.ui.toast('Заметка сохранена', 'success', 1800);
        }
      }
    });

    S.on('study:changed', detail => {
      if (suppressEvents) return;
      const reason = detail && detail.reason ? detail.reason : '';
      if (reason.startsWith('subject') || reason.startsWith('category')) syncExternalChanges();
    });

    S.on('route', route => {
      if (route.view === 'notes') {
        refreshFilters();
        renderList();
        if (route.param) {
          openNote(route.param, { fromRoute: true });
        } else {
          flushSave();
          state.mobileEditor = false;
          updateShell();
          if (!state.selectedId) renderEmptyEditor();
          else if (!noteById(state.selectedId)) {
            state.selectedId = null;
            state.draft = null;
            renderList();
            renderEmptyEditor();
          }
        }
        return;
      }
      flushSave();
      state.mobileEditor = false;
      updateShell();
    });

    window.addEventListener('beforeunload', () => { if (!S.importing) flushSave(); });
  }

  S.modules.push(() => {
    if (!$('#notes')) return;
    refreshFilters();
    renderList();
    renderEmptyEditor();
    updateShell();
    bindEvents();
    S.notes = { create: createNote, open: openNote };
  });
})(window.STB);
