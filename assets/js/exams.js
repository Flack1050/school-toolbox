/* Exam Countdown: обратный отсчёт, темы и прогресс подготовки */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;
  let suppressEvents = 0;

  function examById(id) {
    return store.data.exams.find(exam => exam.id === id) || null;
  }

  function daysInfo(exam) {
    const date = S.date.fromKey(exam.date);
    if (!date) return { days: 0, past: false };
    const days = S.date.dayDiff(new Date(), date);
    return { days, past: days < 0 };
  }

  function clearDeepLink(id) {
    if (S.currentView === 'exams' && S.currentParam === id) {
      history.replaceState(null, '', '#exams');
      S.currentParam = null;
    }
  }

  function countdownMarkup(exam) {
    const { days, past } = daysInfo(exam);
    if (past) {
      const ago = Math.abs(days);
      return `
        <div class="exam-countdown exam-countdown--past">
          <div class="exam-countdown-value">Завершён</div>
          <div class="exam-countdown-caption">${ago} ${S.fmt.plural(ago, 'день', 'дня', 'дней')} назад</div>
        </div>`;
    }
    if (days === 0) {
      return `
        <div class="exam-countdown exam-countdown--today">
          <div class="exam-countdown-value">Сегодня</div>
          <div class="exam-countdown-caption">Удачи на экзамене</div>
        </div>`;
    }
    const soon = days <= 7 ? ' exam-countdown--soon' : '';
    return `
      <div class="exam-countdown${soon}">
        <div class="exam-countdown-value">${days}<small>${S.fmt.plural(days, 'день', 'дня', 'дней')}</small></div>
        <div class="exam-countdown-caption">до экзамена</div>
      </div>`;
  }

  function topicMarkup(exam, topic) {
    const id = `topic-check-${exam.id}-${topic.id}`;
    return `
      <div class="exam-topic${topic.done ? ' is-done' : ''}">
        <input type="checkbox" id="${escapeHtml(id)}" data-exam-topic-toggle data-topic-id="${escapeHtml(topic.id)}"${topic.done ? ' checked' : ''}>
        <label class="exam-topic-title" for="${escapeHtml(id)}">${escapeHtml(topic.title)}</label>
        <button type="button" class="topic-remove" data-exam-topic-remove data-topic-id="${escapeHtml(topic.id)}" aria-label="Удалить тему «${escapeHtml(topic.title)}»" title="Удалить тему">${S.icon('x')}</button>
      </div>`;
  }

  function examCardMarkup(exam) {
    const { past } = daysInfo(exam);
    const total = exam.topics.length;
    const done = exam.topics.filter(topic => topic.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const date = S.date.fromKey(exam.date);
    const dateText = date ? S.fmt.dateFull(date) : exam.date;
    const topics = total
      ? exam.topics.map(topic => topicMarkup(exam, topic)).join('')
      : '<p class="exam-topic-empty">Тем пока нет — добавьте первую ниже.</p>';
    return `
      <article class="card exam-card${past ? ' is-past' : ''}" data-exam-id="${escapeHtml(exam.id)}">
        <div class="exam-card-head">
          ${S.subjectTag(exam.subjectId, 'Без предмета')}
          <div class="exam-card-actions">
            <button type="button" class="icon-btn" data-exam-action="edit" aria-label="Редактировать экзамен «${escapeHtml(exam.title)}»" title="Редактировать">${S.icon('edit')}</button>
            <button type="button" class="icon-btn exam-delete" data-exam-action="delete" aria-label="Удалить экзамен «${escapeHtml(exam.title)}»" title="Удалить">${S.icon('trash')}</button>
          </div>
        </div>
        <div class="exam-card-main">
          <div class="exam-card-heading">
            <h2 class="exam-card-title">${escapeHtml(exam.title)}</h2>
            <p class="exam-card-date">${S.icon('calendar')}${escapeHtml(dateText)}</p>
          </div>
          ${countdownMarkup(exam)}
        </div>
        <div class="exam-progress">
          <div class="exam-progress-head"><span>Подготовка</span><strong>${done} из ${total} тем · ${pct}%</strong></div>
          <div class="progress ${pct === 100 && total ? 'progress--success' : ''}" role="progressbar" aria-label="Изучено тем" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
        </div>
        <div class="exam-topics">${topics}</div>
        <form class="topic-add" data-exam-topic-form novalidate>
          <label class="sr-only" for="topic-new-${escapeHtml(exam.id)}">Новая тема для экзамена «${escapeHtml(exam.title)}»</label>
          <input type="text" id="topic-new-${escapeHtml(exam.id)}" data-topic-input maxlength="160" autocomplete="off" placeholder="Добавить тему…">
          <button type="submit" class="btn" aria-label="Добавить тему">${S.icon('plus')}</button>
        </form>
      </article>`;
  }

  function renderSummary(upcoming) {
    const summary = $('#examSummary');
    if (!summary) return;
    const allExams = store.data.exams;
    if (!allExams.length) {
      summary.hidden = true;
      summary.innerHTML = '';
      return;
    }
    const nearestInfo = upcoming.length ? daysInfo(upcoming[0]) : null;
    let nearest = '—';
    if (nearestInfo) nearest = nearestInfo.days === 0 ? 'Сегодня' : `${nearestInfo.days} ${S.fmt.plural(nearestInfo.days, 'день', 'дня', 'дней')}`;
    const topics = upcoming.flatMap(exam => exam.topics);
    const done = topics.filter(topic => topic.done).length;
    summary.hidden = false;
    summary.className = 'exam-summary summary-strip card summary-strip--3';
    summary.innerHTML = `
      <div class="summary-item"><span class="summary-item-label">Предстоящих</span><span class="summary-item-value">${upcoming.length}</span></div>
      <div class="summary-item"><span class="summary-item-label">Ближайший экзамен</span><span class="summary-item-value">${escapeHtml(nearest)}</span></div>
      <div class="summary-item summary-item--success"><span class="summary-item-label">Тем изучено</span><span class="summary-item-value">${done} / ${topics.length}</span></div>`;
  }

  function renderExams() {
    const list = $('#examList');
    if (!list) return;
    const all = store.data.exams;
    const upcoming = all.filter(exam => daysInfo(exam).days >= 0).sort((a, b) => a.date.localeCompare(b.date));
    const past = all.filter(exam => daysInfo(exam).days < 0).sort((a, b) => b.date.localeCompare(a.date));
    renderSummary(upcoming);

    if (!all.length) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${S.icon('exams')}</div>
          <p class="empty-title">Скоро экзамен?</p>
          <p>Добавьте дату и список тем — Study Hub посчитает дни до экзамена и покажет, сколько материалов уже изучено.</p>
          <button type="button" class="btn primary" data-exam-action="create">${S.icon('plus')}Добавить экзамен</button>
        </div>`;
      return;
    }

    let html = '';
    if (upcoming.length || past.length) {
      if (past.length) {
        html += '<div class="exam-section-title">Предстоящие</div>';
      }
      html += `<div class="exam-grid">${upcoming.map(examCardMarkup).join('') || '<div class="card empty-state empty-state--compact"><div class="empty-icon">' + S.icon('check') + '</div><p class="empty-title">Предстоящих экзаменов нет</p><p>Можно добавить новый экзамен или посмотреть прошедшие.</p></div>'}</div>`;
      if (past.length) {
        html += '<div class="exam-section-title">Прошедшие</div>';
        html += `<div class="exam-grid">${past.map(examCardMarkup).join('')}</div>`;
      }
    }
    list.innerHTML = html;
  }

  function topicRowMarkup(topic, index) {
    const id = topic && topic.id ? ` data-topic-id="${escapeHtml(topic.id)}"` : '';
    const done = topic && topic.done ? 'true' : 'false';
    return `
      <div class="topic-edit-row" data-topic-row${id} data-topic-done="${done}">
        <span class="topic-edit-num">${index}</span>
        <input type="text" data-topic-title maxlength="160" autocomplete="off" placeholder="Название темы" aria-label="Тема ${index}" value="${escapeHtml(topic ? topic.title : '')}">
        <button type="button" class="icon-btn" data-remove-topic aria-label="Удалить тему ${index}" title="Удалить тему">${S.icon('x')}</button>
      </div>`;
  }

  function refreshTopicRows(rowsElement) {
    const rows = Array.from(rowsElement.querySelectorAll('[data-topic-row]'));
    rows.forEach((row, index) => {
      const number = index + 1;
      const num = row.querySelector('.topic-edit-num');
      const input = row.querySelector('[data-topic-title]');
      const remove = row.querySelector('[data-remove-topic]');
      if (num) num.textContent = String(number);
      if (input) input.setAttribute('aria-label', `Тема ${number}`);
      if (remove) {
        remove.setAttribute('aria-label', `Удалить тему ${number}`);
        remove.title = 'Удалить тему';
      }
    });
    const empty = rowsElement.querySelector('.topic-edit-empty');
    if (rows.length) {
      if (empty) empty.remove();
    } else if (!empty) {
      rowsElement.insertAdjacentHTML('beforeend', '<div class="topic-edit-empty">Тем пока нет. Добавьте первую тему — это необязательно.</div>');
    }
  }

  function openExamModal(examId = null) {
    const existing = examId ? examById(examId) : null;
    if (examId && !existing) {
      S.ui.toast('Экзамен не найден — возможно, он уже удалён.', 'error');
      clearDeepLink(examId);
      return;
    }
    const isEdit = Boolean(existing);
    const deepLink = isEdit && S.currentView === 'exams' && S.currentParam === examId;
    const todayKey = S.date.key();
    const value = existing || { title: '', subjectId: '', date: '', topics: [] };
    const initialTopics = value.topics || [];
    const rows = initialTopics.map((topic, index) => topicRowMarkup(topic, index + 1)).join('') || '<div class="topic-edit-empty">Тем пока нет. Добавьте первую тему — это необязательно.</div>';
    const subjects = '<option value="">Без предмета</option>' + store.data.subjects.map(subject => `<option value="${escapeHtml(subject.id)}"${subject.id === value.subjectId ? ' selected' : ''}>${escapeHtml(subject.name)}</option>`).join('');
    const minDate = !isEdit ? ` min="${todayKey}"` : '';

    const content = `
      <form class="exam-form" id="examForm" novalidate>
        <div class="form-grid">
          <div class="field span-2">
            <label for="examTitle">Название экзамена</label>
            <input type="text" id="examTitle" maxlength="160" autocomplete="off" placeholder="Например, Итоговый экзамен по алгебре" value="${escapeHtml(value.title)}">
          </div>
          <div class="field">
            <label for="examSubject">Предмет</label>
            <select id="examSubject">${subjects}</select>
          </div>
          <div class="field">
            <label for="examDate">Дата экзамена</label>
            <input type="date" id="examDate" value="${escapeHtml(value.date)}"${minDate}>
          </div>
        </div>
        <div class="form-section">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Темы для изучения</div>
              <p class="field-hint">Отмечайте изученное прямо в карточке экзамена — прогресс обновится автоматически.</p>
            </div>
            <button type="button" class="btn small" data-exam-add-topic>${S.icon('plus')}Тема</button>
          </div>
          <div class="topic-edit-rows" data-exam-topic-rows>${rows}</div>
        </div>
        <p class="form-error" id="examFormError" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-modal-close>Отмена</button>
          <button type="submit" class="btn primary">${isEdit ? 'Сохранить экзамен' : 'Добавить экзамен'}</button>
        </div>
      </form>`;

    S.ui.openModal({
      title: isEdit ? 'Редактировать экзамен' : 'Новый экзамен',
      content,
      onMount(dialog, close) {
        const form = dialog.querySelector('#examForm');
        const rowsElement = form.querySelector('[data-exam-topic-rows]');
        const error = form.querySelector('#examFormError');
        const addButton = form.querySelector('[data-exam-add-topic]');

        addButton.addEventListener('click', () => {
          const placeholder = rowsElement.querySelector('.topic-edit-empty');
          if (placeholder) placeholder.remove();
          const index = rowsElement.querySelectorAll('[data-topic-row]').length + 1;
          rowsElement.insertAdjacentHTML('beforeend', topicRowMarkup(null, index));
          refreshTopicRows(rowsElement);
          const newRow = rowsElement.lastElementChild;
          const input = newRow && newRow.querySelector('[data-topic-title]');
          if (input) input.focus();
          if (newRow) newRow.scrollIntoView({ block: 'nearest' });
        });

        rowsElement.addEventListener('click', event => {
          const remove = event.target.closest('[data-remove-topic]');
          if (!remove) return;
          const row = remove.closest('[data-topic-row]');
          if (!row) return;
          row.remove();
          refreshTopicRows(rowsElement);
          const inputs = rowsElement.querySelectorAll('[data-topic-title]');
          if (inputs.length) inputs[inputs.length - 1].focus();
          else if (addButton) addButton.focus();
        });

        form.addEventListener('submit', event => {
          event.preventDefault();
          error.textContent = '';
          const title = form.querySelector('#examTitle').value.trim();
          if (!title) {
            error.textContent = 'Введите название экзамена.';
            form.querySelector('#examTitle').focus();
            return;
          }
          const date = form.querySelector('#examDate').value;
          if (!S.date.fromKey(date)) {
            error.textContent = 'Укажите корректную дату экзамена.';
            form.querySelector('#examDate').focus();
            return;
          }
          if (!isEdit && date < todayKey) {
            error.textContent = 'Дата экзамена уже прошла. Выберите сегодняшнюю или будущую дату.';
            form.querySelector('#examDate').focus();
            return;
          }
          const topics = Array.from(rowsElement.querySelectorAll('[data-topic-row]')).map(row => ({
            id: row.dataset.topicId || undefined,
            title: row.querySelector('[data-topic-title]').value.trim(),
            done: row.dataset.topicDone === 'true'
          })).filter(topic => topic.title);
          const payload = {
            title,
            subjectId: form.querySelector('#examSubject').value,
            date,
            topics
          };
          suppressEvents += 1;
          try {
            if (isEdit) store.updateExam(examId, payload);
            else store.createExam(payload);
            close();
            S.ui.toast(isEdit ? 'Экзамен обновлён' : 'Экзамен добавлен', 'success', 2400);
            renderExams();
          } catch (err) {
            error.textContent = err.message || 'Не удалось сохранить экзамен.';
          } finally {
            suppressEvents -= 1;
          }
        });
      },
      onClose() {
        if (deepLink) clearDeepLink(examId);
      }
    });
  }

  function openCreate() {
    openExamModal();
  }

  function openEdit(id) {
    openExamModal(id);
  }

  function focusTopicInput(examId) {
    const input = document.getElementById(`topic-new-${examId}`);
    if (input) input.focus();
  }

  function focusTopicCheckbox(examId, topicId) {
    const input = document.getElementById(`topic-check-${examId}-${topicId}`);
    if (input) input.focus();
  }

  async function handleDeleteExam(examId) {
    const exam = examById(examId);
    if (!exam) { renderExams(); return; }
    const confirmed = await S.ui.confirm({
      title: 'Удалить экзамен?',
      message: `<p>Экзамен <strong>${escapeHtml(exam.title)}</strong> и список его тем будут удалены. Это действие нельзя отменить.</p>`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed) return;
    suppressEvents += 1;
    try {
      store.deleteExam(examId);
      renderExams();
      S.ui.toast('Экзамен удалён', 'success', 2300);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось удалить экзамен.', 'error');
    } finally {
      suppressEvents -= 1;
    }
  }

  async function handleDeleteTopic(examId, topicId) {
    const exam = examById(examId);
    const topic = exam && exam.topics.find(item => item.id === topicId);
    if (!exam || !topic) { renderExams(); return; }
    const confirmed = await S.ui.confirm({
      title: 'Удалить тему?',
      message: `<p>Тема <strong>${escapeHtml(topic.title)}</strong> будет удалена из подготовки к экзамену <strong>${escapeHtml(exam.title)}</strong>.</p>`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed) return;
    suppressEvents += 1;
    try {
      store.deleteExamTopic(examId, topicId);
      renderExams();
      focusTopicInput(examId);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось удалить тему.', 'error');
    } finally {
      suppressEvents -= 1;
    }
  }

  function bindEvents() {
    $('#examNewBtn').addEventListener('click', openCreate);
    const list = $('#examList');

    list.addEventListener('click', event => {
      const action = event.target.closest('[data-exam-action]');
      if (action) {
        event.preventDefault();
        const card = action.closest('[data-exam-id]');
        const examId = card ? card.dataset.examId : null;
        if (action.dataset.examAction === 'create') openCreate();
        else if (action.dataset.examAction === 'edit' && examId) openEdit(examId);
        else if (action.dataset.examAction === 'delete' && examId) handleDeleteExam(examId);
        return;
      }
      const remove = event.target.closest('[data-exam-topic-remove]');
      if (remove) {
        event.preventDefault();
        const card = remove.closest('[data-exam-id]');
        if (card) handleDeleteTopic(card.dataset.examId, remove.dataset.topicId);
      }
    });

    list.addEventListener('change', event => {
      const checkbox = event.target.closest('[data-exam-topic-toggle]');
      if (!checkbox) return;
      const card = checkbox.closest('[data-exam-id]');
      if (!card) return;
      suppressEvents += 1;
      try {
        store.toggleExamTopic(card.dataset.examId, checkbox.dataset.topicId, checkbox.checked);
        renderExams();
        focusTopicCheckbox(card.dataset.examId, checkbox.dataset.topicId);
      } catch (error) {
        S.ui.toast(error.message || 'Не удалось обновить тему.', 'error');
        renderExams();
      } finally {
        suppressEvents -= 1;
      }
    });

    list.addEventListener('submit', event => {
      const form = event.target.closest('[data-exam-topic-form]');
      if (!form) return;
      event.preventDefault();
      const card = form.closest('[data-exam-id]');
      if (!card) return;
      const input = form.querySelector('[data-topic-input]');
      const title = input ? input.value.trim() : '';
      if (!title) {
        if (input) input.focus();
        return;
      }
      suppressEvents += 1;
      try {
        store.addExamTopic(card.dataset.examId, title);
        renderExams();
        focusTopicInput(card.dataset.examId);
      } catch (error) {
        S.ui.toast(error.message || 'Не удалось добавить тему.', 'error');
        if (input) input.focus();
      } finally {
        suppressEvents -= 1;
      }
    });

    S.on('study:changed', detail => {
      if (suppressEvents) return;
      const reason = detail && detail.reason ? detail.reason : '';
      if (reason.startsWith('subject')) renderExams();
    });

    S.on('route', route => {
      if (route.view !== 'exams') return;
      renderExams();
      if (route.param) openEdit(route.param);
    });
  }

  S.modules.push(() => {
    if (!$('#exams')) return;
    bindEvents();
    renderExams();
    S.exams = { openCreate, openEdit };
  });
})(window.STB);
