/* Настройки: профиль, предметы, категории, резервные копии и сброс данных */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;
  let profileSaveTimer = null;
  let storageInfoTimer = null;

  function setMessage(element, text, ok = false) {
    if (!element) return;
    element.textContent = text;
    element.className = 'msg' + (ok ? ' ok' : '');
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  }

  function storageBytes() {
    return S.storage.keys().reduce((sum, key) => {
      const raw = S.storage.getRaw(key) || '';
      return sum + raw.length * 2;
    }, 0);
  }

  function refreshStorageInfo() {
    const info = $('#storageInfo');
    if (!info) return;
    if (!S.storage.available()) {
      info.classList.add('is-warning');
      info.innerHTML = `${S.icon('alert-triangle')}<span><strong>Хранилище недоступно.</strong> Данные не сохранятся после перезагрузки страницы. Проверьте настройки приватности браузера.</span>`;
      return;
    }
    info.classList.remove('is-warning');
    info.innerHTML = `${S.icon('shield')}<span><strong>Занято ${formatBytes(storageBytes())}.</strong> Данные не покидают это устройство.</span>`;
  }

  function scheduleStorageInfo() {
    clearTimeout(storageInfoTimer);
    storageInfoTimer = setTimeout(refreshStorageInfo, 250);
  }

  function renderSubjects() {
    const list = $('#subjectManager');
    if (!list) return;
    const subjects = store.data.subjects;
    const count = $('#subjectCount');
    if (count) count.textContent = String(subjects.length);
    if (!subjects.length) {
      list.innerHTML = '<div class="manager-empty">Пока нет предметов. Добавьте первый — например, «География».</div>';
      return;
    }
    list.innerHTML = subjects.map(subject => {
      const usage = store.subjectUsage(subject.id);
      const usageText = usage.total ? `${usage.total} ${S.fmt.plural(usage.total, 'запись', 'записи', 'записей')}` : 'не используется';
      return `
        <div class="manager-row" data-subject-id="${escapeHtml(subject.id)}">
          <div class="manager-main">
            <span class="manager-color" style="--manager-color:${escapeHtml(subject.color)}"></span>
            <span class="manager-name">${escapeHtml(subject.name)}</span>
          </div>
          <span class="manager-usage">${usageText}</span>
          <div class="manager-actions">
            <button type="button" class="icon-btn" data-subject-action="edit" aria-label="Редактировать предмет «${escapeHtml(subject.name)}»" title="Редактировать">${S.icon('edit')}</button>
            <button type="button" class="icon-btn manager-delete" data-subject-action="delete" aria-label="Удалить предмет «${escapeHtml(subject.name)}»" title="Удалить">${S.icon('trash')}</button>
          </div>
        </div>`;
    }).join('');
  }

  function renderCategories() {
    const list = $('#categoryManager');
    if (!list) return;
    const categories = store.data.noteCategories;
    const count = $('#categoryCount');
    if (count) count.textContent = String(categories.length);
    if (!categories.length) {
      list.innerHTML = '<div class="manager-empty">Категорий пока нет. Добавьте, например, «Формулы» или «Словарь».</div>';
      return;
    }
    list.innerHTML = categories.map(category => {
      const usage = store.categoryUsage(category);
      const usageText = usage ? `${usage} ${S.fmt.plural(usage, 'заметка', 'заметки', 'заметок')}` : 'не используется';
      return `
        <div class="manager-row" data-category-name="${escapeHtml(category)}">
          <div class="manager-main">
            <span class="manager-color" style="--manager-color:var(--accent)"></span>
            <span class="manager-name">${escapeHtml(category)}</span>
          </div>
          <span class="manager-usage">${usageText}</span>
          <div class="manager-actions">
            <button type="button" class="icon-btn" data-category-action="edit" aria-label="Переименовать категорию «${escapeHtml(category)}»" title="Редактировать">${S.icon('edit')}</button>
            <button type="button" class="icon-btn manager-delete" data-category-action="delete" aria-label="Удалить категорию «${escapeHtml(category)}»" title="Удалить">${S.icon('trash')}</button>
          </div>
        </div>`;
    }).join('');
  }

  function findSubject(id) {
    return store.data.subjects.find(subject => subject.id === id) || null;
  }

  function openSubjectEdit(id) {
    const subject = findSubject(id);
    if (!subject) { renderSubjects(); return; }
    const content = `
      <form class="subject-form" id="subjectEditForm" novalidate>
        <div class="field">
          <label for="subjectEditName">Название предмета</label>
          <input type="text" id="subjectEditName" maxlength="60" autocomplete="off" value="${escapeHtml(subject.name)}">
        </div>
        <div class="field field--color">
          <label for="subjectEditColor">Цвет</label>
          <input type="color" id="subjectEditColor" value="${escapeHtml(subject.color)}">
        </div>
        <p class="form-error" id="subjectEditError" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-modal-close>Отмена</button>
          <button type="submit" class="btn primary">Сохранить</button>
        </div>
      </form>`;
    S.ui.openModal({
      title: 'Редактировать предмет',
      size: 'sm',
      content,
      onMount(dialog) {
        const form = dialog.querySelector('#subjectEditForm');
        const error = form.querySelector('#subjectEditError');
        form.addEventListener('submit', event => {
          event.preventDefault();
          error.textContent = '';
          try {
            store.updateSubject(id, {
              name: form.querySelector('#subjectEditName').value,
              color: form.querySelector('#subjectEditColor').value
            });
            S.ui.closeModal();
            setMessage($('#subjectMsg'), 'Предмет обновлён.', true);
          } catch (err) {
            error.textContent = err.message || 'Не удалось сохранить предмет.';
          }
        });
      }
    });
  }

  async function deleteSubject(id) {
    const subject = findSubject(id);
    if (!subject) { renderSubjects(); return; }
    const usage = store.subjectUsage(id);
    const extra = usage.total
      ? `<p>Предмет используется в ${usage.total} ${S.fmt.plural(usage.total, 'записи', 'записях', 'записях')}: задания, заметки, наборы и экзамены останутся, но потеряют привязку к предмету.</p>`
      : '';
    const confirmed = await S.ui.confirm({
      title: 'Удалить предмет?',
      message: `<p>Предмет <strong>${escapeHtml(subject.name)}</strong> будет удалён из списка.</p>${extra}`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed) return;
    try {
      store.deleteSubject(id);
      setMessage($('#subjectMsg'), 'Предмет удалён.', true);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось удалить предмет.', 'error');
    }
  }

  function openCategoryEdit(name) {
    if (!store.data.noteCategories.includes(name)) { renderCategories(); return; }
    const content = `
      <form class="category-form" id="categoryEditForm" novalidate>
        <div class="field">
          <label for="categoryEditName">Название категории</label>
          <input type="text" id="categoryEditName" maxlength="60" autocomplete="off" value="${escapeHtml(name)}">
        </div>
        <p class="form-error" id="categoryEditError" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-modal-close>Отмена</button>
          <button type="submit" class="btn primary">Сохранить</button>
        </div>
      </form>`;
    S.ui.openModal({
      title: 'Редактировать категорию',
      size: 'sm',
      content,
      onMount(dialog) {
        const form = dialog.querySelector('#categoryEditForm');
        const error = form.querySelector('#categoryEditError');
        form.addEventListener('submit', event => {
          event.preventDefault();
          error.textContent = '';
          try {
            store.renameCategory(name, form.querySelector('#categoryEditName').value);
            S.ui.closeModal();
            setMessage($('#categoryMsg'), 'Категория обновлена.', true);
          } catch (err) {
            error.textContent = err.message || 'Не удалось переименовать категорию.';
          }
        });
      }
    });
  }

  async function deleteCategory(name) {
    if (!store.data.noteCategories.includes(name)) { renderCategories(); return; }
    const usage = store.categoryUsage(name);
    const extra = usage
      ? `<p>Категория указана в ${usage} ${S.fmt.plural(usage, 'заметке', 'заметках', 'заметках')}. Заметки сохранятся и останутся без категории.</p>`
      : '';
    const confirmed = await S.ui.confirm({
      title: 'Удалить категорию?',
      message: `<p>Категория <strong>${escapeHtml(name)}</strong> будет удалена из списка.</p>${extra}`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed) return;
    try {
      store.deleteCategory(name);
      setMessage($('#categoryMsg'), 'Категория удалена.', true);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось удалить категорию.', 'error');
    }
  }

  function bindProfile() {
    const input = $('#profileName');
    if (!input) return;
    input.value = store.data.profile.name;
    input.addEventListener('input', () => {
      clearTimeout(profileSaveTimer);
      profileSaveTimer = setTimeout(() => {
        profileSaveTimer = null;
        try { store.setProfileName(input.value); } catch (error) { /* длина ограничена полем */ }
      }, 400);
    });
    input.addEventListener('blur', () => {
      clearTimeout(profileSaveTimer);
      profileSaveTimer = null;
      try { store.setProfileName(input.value); } catch (error) { /* ничего */ }
    });
    window.addEventListener('beforeunload', () => {
      if (S.importing || !profileSaveTimer) return;
      clearTimeout(profileSaveTimer);
      profileSaveTimer = null;
      try { store.setProfileName(input.value); } catch (error) { /* ничего */ }
    });
  }

  function bindSubjects() {
    const form = $('#subjectAddForm');
    const nameInput = $('#subjectNewName');
    const colorInput = $('#subjectNewColor');
    const message = $('#subjectMsg');
    if (!form) return;
    nameInput.addEventListener('input', () => { if (message.textContent) setMessage(message, ''); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        const subject = store.createSubject({ name: nameInput.value, color: colorInput.value });
        nameInput.value = '';
        colorInput.value = store.subjectColors[store.data.subjects.length % store.subjectColors.length];
        setMessage(message, `Предмет «${subject.name}» добавлен.`, true);
        nameInput.focus();
      } catch (error) {
        setMessage(message, error.message || 'Не удалось добавить предмет.');
        nameInput.focus();
      }
    });
    const list = $('#subjectManager');
    list.addEventListener('click', event => {
      const button = event.target.closest('[data-subject-action]');
      if (!button) return;
      const row = button.closest('[data-subject-id]');
      if (!row) return;
      if (button.dataset.subjectAction === 'edit') openSubjectEdit(row.dataset.subjectId);
      else if (button.dataset.subjectAction === 'delete') deleteSubject(row.dataset.subjectId);
    });
  }

  function bindCategories() {
    const form = $('#categoryAddForm');
    const nameInput = $('#categoryNewName');
    const message = $('#categoryMsg');
    if (!form) return;
    nameInput.addEventListener('input', () => { if (message.textContent) setMessage(message, ''); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        const name = store.addCategory({ name: nameInput.value });
        nameInput.value = '';
        setMessage(message, `Категория «${name}» добавлена.`, true);
        nameInput.focus();
      } catch (error) {
        setMessage(message, error.message || 'Не удалось добавить категорию.');
        nameInput.focus();
      }
    });
    const list = $('#categoryManager');
    list.addEventListener('click', event => {
      const button = event.target.closest('[data-category-action]');
      if (!button) return;
      const row = button.closest('[data-category-name]');
      if (!row) return;
      if (button.dataset.categoryAction === 'edit') openCategoryEdit(row.dataset.categoryName);
      else if (button.dataset.categoryAction === 'delete') deleteCategory(row.dataset.categoryName);
    });
  }

  async function resetAllData() {
    const confirmed = await S.ui.confirm({
      title: 'Сбросить все данные?',
      message: '<p>Будут удалены <strong>все задания, заметки, карточки, экзамены, настройки и история инструментов</strong>. Это действие нельзя отменить.</p><p>Если данные ещё могут понадобиться, сначала экспортируйте резервную копию.</p>',
      confirmLabel: 'Удалить всё',
      danger: true
    });
    if (!confirmed) return;
    S.importing = true;
    S.storage.clearAll();
    location.reload();
  }

  function bindBackup() {
    const exportButton = $('#exportData');
    const importInput = $('#importFile');
    const importMessage = $('#importMsg');
    const resetButton = $('#resetData');
    if (exportButton) {
      exportButton.addEventListener('click', () => {
        try {
          S.backup.exportFile();
          S.ui.toast('Резервная копия скачана', 'success', 2400);
        } catch (error) {
          setMessage(importMessage, 'Не удалось создать файл резервной копии.');
        }
      });
    }
    if (resetButton) resetButton.addEventListener('click', resetAllData);

    if (importInput) {
      importInput.addEventListener('change', async () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        setMessage(importMessage, '');
        if (file.size > 10 * 1024 * 1024) {
          setMessage(importMessage, 'Файл слишком большой: резервная копия должна быть меньше 10 МБ.');
          importInput.value = '';
          return;
        }
        let parsed;
        try {
          const text = await file.text();
          parsed = JSON.parse(text);
        } catch (error) {
          setMessage(importMessage, 'Не удалось прочитать JSON. Проверьте, что файл не повреждён.');
          importInput.value = '';
          return;
        }
        const validation = S.backup.validateBackup(parsed);
        if (!validation.ok) {
          setMessage(importMessage, validation.error);
          importInput.value = '';
          return;
        }
        importInput.value = '';
        const summary = validation.summary;
        const parts = [
          `${summary.tasks} ${S.fmt.plural(summary.tasks, 'задание', 'задания', 'заданий')}`,
          `${summary.notes} ${S.fmt.plural(summary.notes, 'заметка', 'заметки', 'заметок')}`,
          `${summary.decks} ${S.fmt.plural(summary.decks, 'набор', 'набора', 'наборов')} (${summary.cards} ${S.fmt.plural(summary.cards, 'карточка', 'карточки', 'карточек')})`,
          `${summary.exams} ${S.fmt.plural(summary.exams, 'экзамен', 'экзамена', 'экзаменов')}`
        ].join(', ');
        const exported = validation.summary.exportedAt ? S.fmt.dateTime(validation.summary.exportedAt) : '';
        const confirmed = await S.ui.confirm({
          title: 'Импортировать резервную копию?',
          message: `<p>В копии: ${escapeHtml(parts)}.</p>${exported ? `<p class="field-hint">Файл создан: ${escapeHtml(exported)}.</p>` : ''}<p><strong>Текущие данные будут заменены.</strong> Если они ещё нужны, сначала экспортируйте их.</p>`,
          confirmLabel: 'Импортировать',
          danger: true
        });
        if (!confirmed) return;
        try {
          S.backup.applyBackup(validation.data);
          S.importing = true;
          try { sessionStorage.setItem('stb:flash', 'Данные импортированы из резервной копии.'); } catch (error) { /* sessionStorage недоступен */ }
          location.reload();
        } catch (error) {
          setMessage(importMessage, error.message || 'Не удалось импортировать данные.');
          S.ui.toast(error.message || 'Не удалось импортировать данные.', 'error');
        }
      });
    }
  }

  S.modules.push(() => {
    if (!$('#settings')) return;
    bindProfile();
    bindSubjects();
    bindCategories();
    bindBackup();
    renderSubjects();
    renderCategories();
    refreshStorageInfo();

    S.on('study:changed', detail => {
      const reason = detail && detail.reason ? detail.reason : '';
      // Счётчики использования зависят от заданий, заметок, наборов и экзаменов,
      // поэтому список предметов и категорий обновляем при любом изменении данных.
      renderSubjects();
      renderCategories();
      if (reason === 'profile:update' && document.activeElement !== $('#profileName')) {
        const input = $('#profileName');
        if (input) input.value = store.data.profile.name;
      }
      scheduleStorageInfo();
    });
  });
})(window.STB);
