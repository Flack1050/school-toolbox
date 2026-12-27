/* Homework Manager: список, фильтры, сортировка, статистика и формы заданий */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;

  const state = { subject: '', status: 'active', sort: 'due-asc', query: '' };
  const SORTS = ['due-asc', 'due-desc', 'priority', 'created'];
  const STATUS_FILTERS = ['active', 'todo', 'doing', 'done', 'all'];
  const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };

  function taskById(id) {
    return store.data.tasks.find(task => task.id === id) || null;
  }

  function subjectOptions(selected = '') {
    const options = ['<option value="">Без предмета</option>'];
    store.data.subjects.forEach(subject => {
      options.push(`<option value="${escapeHtml(subject.id)}"${subject.id === selected ? ' selected' : ''}>${escapeHtml(subject.name)}</option>`);
    });
    return options.join('');
  }

  function statusOptions(selected = 'todo') {
    return store.statuses.map(status => `<option value="${status}"${status === selected ? ' selected' : ''}>${escapeHtml(S.labels.status[status])}</option>`).join('');
  }

  function clearDeepLink(id) {
    if (S.currentView === 'tasks' && S.currentParam === id) {
      history.replaceState(null, '', '#tasks');
      S.currentParam = null;
    }
  }

  function clearFormError(form) {
    const error = form.querySelector('.form-error');
    if (error) error.textContent = '';
  }

  function focusField(form, selector) {
    const field = form.querySelector(selector);
    if (field) field.focus();
  }

  function openForm(taskId = null) {
    const existing = taskId ? taskById(taskId) : null;
    if (taskId && !existing) {
      S.ui.toast('Задание не найдено — возможно, оно уже удалено.', 'error');
      clearDeepLink(taskId);
      return;
    }
    const isEdit = Boolean(existing);
    const deepLink = isEdit && S.currentView === 'tasks' && S.currentParam === taskId;
    const value = existing || {
      title: '',
      description: '',
      subjectId: '',
      priority: 'medium',
      status: 'todo',
      due: null
    };
    const priorityOptions = ['low', 'medium', 'high'].map(priority => `
      <label class="seg-option">
        <input type="radio" name="taskPriority" value="${priority}"${value.priority === priority ? ' checked' : ''}>
        <span>${escapeHtml(S.labels.priority[priority])}</span>
      </label>`).join('');

    const content = `
      <form class="task-form" id="taskForm" novalidate>
        <div class="form-grid">
          <div class="field span-2">
            <label for="taskTitle">Название</label>
            <input type="text" id="taskTitle" name="title" maxlength="160" autocomplete="off" placeholder="Например, задачи по алгебре № 12–18" value="${escapeHtml(value.title)}">
          </div>
          <div class="field">
            <label for="taskSubject">Предмет</label>
            <select id="taskSubject" name="subjectId">${subjectOptions(value.subjectId)}</select>
          </div>
          <div class="field">
            <span class="field-label-like" id="taskPriorityLabel">Приоритет</span>
            <div class="segmented segmented--full" role="radiogroup" aria-labelledby="taskPriorityLabel">${priorityOptions}</div>
          </div>
          <div class="field">
            <label for="taskDue">Дедлайн</label>
            <input type="datetime-local" id="taskDue" name="due" value="${escapeHtml(S.fmt.toLocalInput(value.due))}">
          </div>
          <div class="field">
            <label for="taskStatus">Статус</label>
            <select id="taskStatus" name="status">${statusOptions(value.status)}</select>
          </div>
          <div class="field span-2">
            <label for="taskDescription">Описание</label>
            <textarea id="taskDescription" name="description" rows="4" maxlength="3000" placeholder="Что именно нужно сделать?">${escapeHtml(value.description || '')}</textarea>
          </div>
        </div>
        <p class="form-error" id="taskFormError" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-modal-close>Отмена</button>
          <button type="submit" class="btn primary">${isEdit ? 'Сохранить изменения' : 'Добавить задание'}</button>
        </div>
      </form>`;

    let closed = false;
    S.ui.openModal({
      title: isEdit ? 'Редактировать задание' : 'Новое задание',
      content,
      onMount(dialog, close) {
        const form = dialog.querySelector('#taskForm');
        const error = form.querySelector('#taskFormError');
        form.addEventListener('submit', event => {
          event.preventDefault();
          clearFormError(form);
          const title = form.querySelector('#taskTitle').value.trim();
          if (!title) {
            error.textContent = 'Введите название задания.';
            focusField(form, '#taskTitle');
            return;
          }
          const dueValue = form.querySelector('#taskDue').value;
          let due = null;
          if (dueValue) {
            const parsed = new Date(dueValue);
            if (Number.isNaN(parsed.getTime())) {
              error.textContent = 'Укажите корректный дедлайн.';
              focusField(form, '#taskDue');
              return;
            }
            due = parsed.toISOString();
          }
          const payload = {
            title,
            description: form.querySelector('#taskDescription').value,
            subjectId: form.querySelector('#taskSubject').value,
            due,
            priority: form.querySelector('input[name="taskPriority"]:checked').value,
            status: form.querySelector('#taskStatus').value
          };
          try {
            if (isEdit) store.updateTask(taskId, payload);
            else store.createTask(payload);
            close();
            S.ui.toast(isEdit ? 'Задание обновлено' : 'Задание добавлено', 'success', 2400);
          } catch (err) {
            error.textContent = err.message || 'Не удалось сохранить задание.';
          }
        });
      },
      onClose() {
        if (closed) return;
        closed = true;
        if (deepLink) clearDeepLink(taskId);
      }
    });
  }

  function openCreate() {
    openForm();
  }

  function openEdit(id) {
    openForm(id);
  }

  const FILTERED_MESSAGES = {
    'active': 'Нет активных заданий',
    'todo': 'Нет заданий, ожидающих выполнения',
    'doing': 'Нет заданий в работе',
    'done': 'Пока нет выполненных заданий',
    'all': 'Нет заданий'
  };

  function renderFilters() {
    const subjects = store.data.subjects;
    if (state.subject && !subjects.some(subject => subject.id === state.subject)) state.subject = '';
    if (!STATUS_FILTERS.includes(state.status)) state.status = 'active';
    if (!SORTS.includes(state.sort)) state.sort = 'due-asc';

    const subjectSelect = $('#taskSubjectFilter');
    subjectSelect.innerHTML = '<option value="">Все предметы</option>' + subjects.map(subject => `<option value="${escapeHtml(subject.id)}">${escapeHtml(subject.name)}</option>`).join('');
    subjectSelect.value = state.subject;

    const statusSelect = $('#taskStatusFilter');
    statusSelect.value = state.status;
    const sortSelect = $('#taskSort');
    sortSelect.value = state.sort;
  }

  function sortTasks(tasks) {
    const compareDueAsc = (a, b) => {
      if (!a.due && !b.due) return 0;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return new Date(a.due) - new Date(b.due);
    };
    return tasks.slice().sort((a, b) => {
      const doneA = a.status === 'done' ? 1 : 0;
      const doneB = b.status === 'done' ? 1 : 0;
      if (doneA !== doneB) return doneA - doneB;
      if (state.sort === 'due-asc') return compareDueAsc(a, b) || new Date(b.createdAt) - new Date(a.createdAt);
      if (state.sort === 'due-desc') {
        if (!a.due && !b.due) return new Date(b.createdAt) - new Date(a.createdAt);
        if (!a.due) return 1;
        if (!b.due) return -1;
        return (new Date(b.due) - new Date(a.due)) || (new Date(b.createdAt) - new Date(a.createdAt));
      }
      if (state.sort === 'priority') {
        return (PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]) || compareDueAsc(a, b) || new Date(b.createdAt) - new Date(a.createdAt);
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  function renderRow(task) {
    const done = task.status === 'done';
    const dueInfo = S.fmt.due(task.due, done);
    const overdue = !done && dueInfo.overdue;
    const classes = ['task-row', 'card'];
    if (overdue) classes.push('is-overdue');
    if (done) classes.push('is-done');
    const priorityLabel = S.labels.priority[task.priority] || task.priority;
    const statusLabel = S.labels.status[task.status] || task.status;
    const statusOptionsHtml = store.statuses.map(status => `<option value="${status}"${task.status === status ? ' selected' : ''}>${escapeHtml(S.labels.status[status])}</option>`).join('');
    const checkLabel = done ? 'Вернуть задание в работу' : 'Отметить задание выполненным';
    return `
      <article class="${classes.join(' ')}" data-task-id="${escapeHtml(task.id)}">
        <button type="button" class="task-check${done ? ' is-checked' : ''}" data-task-action="toggle" aria-label="${checkLabel}" aria-pressed="${done}">${done ? S.icon('check') : ''}</button>
        <div class="task-main">
          <div class="task-title-line">
            <button type="button" class="task-title-btn" data-task-action="edit">${escapeHtml(task.title)}</button>
          </div>
          ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}
          <div class="task-meta">
            ${S.subjectTag(task.subjectId, 'Без предмета')}
            <span class="priority priority--${escapeHtml(task.priority)}">${escapeHtml(priorityLabel)}</span>
            <span class="due-chip due-chip--${dueInfo.tone}">${S.icon('clock')}${escapeHtml(dueInfo.text)}</span>
          </div>
        </div>
        <div class="task-controls">
          <select class="task-status-select status-${escapeHtml(task.status)}" data-task-status aria-label="Статус задания: ${escapeHtml(statusLabel)}">${statusOptionsHtml}</select>
          <button type="button" class="icon-btn task-icon-btn" data-task-action="edit" aria-label="Редактировать задание" title="Редактировать">${S.icon('edit')}</button>
          <button type="button" class="icon-btn task-icon-btn task-icon-btn--danger" data-task-action="delete" aria-label="Удалить задание" title="Удалить">${S.icon('trash')}</button>
        </div>
      </article>`;
  }

  function emptyState({ title, text, action, actionLabel }) {
    return `
      <div class="empty-state">
        <div class="empty-icon">${S.icon('tasks')}</div>
        <p class="empty-title">${escapeHtml(title)}</p>
        <p>${escapeHtml(text)}</p>
        <button type="button" class="btn ${action === 'create' ? 'primary' : ''}" data-task-action="${action}">
          ${S.icon(action === 'create' ? 'plus' : 'rotate')}${escapeHtml(actionLabel)}
        </button>
      </div>`;
  }

  function renderList() {
    const now = new Date();
    const list = $('#taskList');
    const allTasks = store.data.tasks;
    let tasks = allTasks.slice();
    const query = state.query.trim().toLocaleLowerCase('ru');

    if (state.subject) tasks = tasks.filter(task => task.subjectId === state.subject);
    if (state.status === 'active') tasks = tasks.filter(task => task.status !== 'done');
    else if (state.status !== 'all') tasks = tasks.filter(task => task.status === state.status);
    if (query) {
      tasks = tasks.filter(task => {
        const subject = store.data.subjects.find(item => item.id === task.subjectId);
        const haystack = [task.title, task.description, subject ? subject.name : ''].join(' ').toLocaleLowerCase('ru');
        return haystack.includes(query);
      });
    }
    tasks = sortTasks(tasks);

    if (!allTasks.length) {
      list.innerHTML = emptyState({
        title: 'Пока нет заданий',
        text: 'Добавьте первое домашнее задание: укажите предмет, срок и приоритет, а Study Hub напомнит о дедлайне.',
        action: 'create',
        actionLabel: 'Добавить задание'
      });
      return;
    }
    if (!tasks.length) {
      const title = query ? 'Ничего не найдено' : (FILTERED_MESSAGES[state.status] || 'Нет заданий');
      const text = query
        ? 'Попробуйте изменить поисковый запрос или сбросить фильтры.'
        : 'Измените фильтр или добавьте новое задание.';
      list.innerHTML = emptyState({ title, text, action: 'reset-filters', actionLabel: 'Сбросить фильтры' });
      return;
    }
    list.innerHTML = tasks.map(renderRow).join('');
  }

  function renderOverview() {
    const all = store.data.tasks;
    const total = all.length;
    const done = all.filter(task => task.status === 'done').length;
    const remaining = total - done;
    const now = new Date();
    const todayStart = S.date.startOfDay(now).getTime();
    const todayEnd = S.date.endOfDay(now).getTime();
    const overdue = all.filter(task => task.status !== 'done' && task.due && new Date(task.due).getTime() < now.getTime()).length;
    const today = all.filter(task => {
      if (task.status === 'done' || !task.due) return false;
      const time = new Date(task.due).getTime();
      return time >= todayStart && time <= todayEnd;
    }).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const summaryText = total
      ? `Осталось ${remaining} ${S.fmt.plural(remaining, 'задание', 'задания', 'заданий')} · ${pct}% плана выполнено`
      : 'Добавьте первое задание — и прогресс начнёт расти.';
    $('#taskOverview').innerHTML = `
      <div class="task-summary">
        <div class="task-summary-main">
          <div class="task-summary-top">
            <span class="eyebrow">Общий прогресс</span>
            <strong>${done} из ${total} выполнено</strong>
          </div>
          <div class="progress progress--success" role="progressbar" aria-label="Выполнение заданий" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
          <p>${escapeHtml(summaryText)}</p>
        </div>
        <div class="task-summary-stats">
          <div class="mini-stat"><span>Осталось</span><strong>${remaining}</strong></div>
          <div class="mini-stat"><span>Сегодня</span><strong>${today}</strong></div>
          <div class="mini-stat mini-stat--danger"><span>Просрочено</span><strong>${overdue}</strong></div>
        </div>
      </div>`;
  }

  function renderAll() {
    renderFilters();
    renderOverview();
    renderList();
    const search = $('#taskSearch');
    if (search && document.activeElement !== search) search.value = state.query;
  }

  function resetFilters() {
    state.subject = '';
    state.status = 'active';
    state.sort = 'due-asc';
    state.query = '';
    const search = $('#taskSearch');
    if (search) search.value = '';
    renderAll();
  }

  async function handleDelete(id) {
    const task = taskById(id);
    if (!task) {
      S.ui.toast('Задание уже удалено.', 'error');
      renderAll();
      return;
    }
    const confirmed = await S.ui.confirm({
      title: 'Удалить задание?',
      message: `<p>Задание <strong>${escapeHtml(task.title)}</strong> будет удалено. Это действие нельзя отменить.</p>`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed) return;
    try {
      store.deleteTask(id);
      S.ui.toast('Задание удалено', 'success', 2200);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось удалить задание.', 'error');
      renderAll();
    }
  }

  function toggleTask(id) {
    const task = taskById(id);
    if (!task) return;
    const next = task.status === 'done' ? 'todo' : 'done';
    try {
      store.setTaskStatus(id, next);
      S.ui.toast(next === 'done' ? 'Задание выполнено' : 'Задание возвращено в работу', 'success', 2200);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось изменить статус.', 'error');
    }
  }

  function bindEvents() {
    $('#taskNewBtn').addEventListener('click', openCreate);

    const search = $('#taskSearch');
    search.addEventListener('input', () => {
      state.query = search.value;
      renderList();
    });
    $('#taskSubjectFilter').addEventListener('change', event => {
      state.subject = event.target.value;
      renderList();
    });
    $('#taskStatusFilter').addEventListener('change', event => {
      state.status = event.target.value;
      renderList();
    });
    $('#taskSort').addEventListener('change', event => {
      state.sort = event.target.value;
      renderList();
    });

    const list = $('#taskList');
    list.addEventListener('click', event => {
      const actionTarget = event.target.closest('[data-task-action]');
      if (!actionTarget) return;
      const action = actionTarget.dataset.taskAction;
      if (action === 'create') {
        event.preventDefault();
        openCreate();
        return;
      }
      if (action === 'reset-filters') {
        event.preventDefault();
        resetFilters();
        return;
      }
      const row = event.target.closest('[data-task-id]');
      if (!row) return;
      const id = row.dataset.taskId;
      if (action === 'toggle') {
        event.preventDefault();
        toggleTask(id);
      } else if (action === 'edit') {
        event.preventDefault();
        openEdit(id);
      } else if (action === 'delete') {
        event.preventDefault();
        handleDelete(id);
      }
    });
    list.addEventListener('change', event => {
      const select = event.target.closest('[data-task-status]');
      if (!select) return;
      const row = select.closest('[data-task-id]');
      if (!row) return;
      try {
        store.setTaskStatus(row.dataset.taskId, select.value);
      } catch (error) {
        S.ui.toast(error.message || 'Не удалось изменить статус.', 'error');
        renderAll();
      }
    });

    S.on('study:changed', detail => {
      const reason = detail && detail.reason ? detail.reason : '';
      if (reason.startsWith('task') || reason.startsWith('subject')) renderAll();
    });

    S.on('route', route => {
      if (route.view === 'tasks' && route.param) openEdit(route.param);
    });
  }

  S.modules.push(() => {
    if (!$('#tasks')) return;
    bindEvents();
    renderAll();
    S.tasks = { openCreate, openEdit };
  });
})(window.STB);
