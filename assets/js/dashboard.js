/* Study Dashboard: приветствие, план на день, дедлайны, прогресс, экзамены, Pomodoro и заметки */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;
  const HERO_RING = 2 * Math.PI * 42;

  function isOverdue(task, nowMs) {
    return task.status !== 'done' && task.due && new Date(task.due).getTime() < nowMs;
  }

  function activeTasks() {
    return store.data.tasks.filter(task => task.status !== 'done');
  }

  function flatCards() {
    return store.data.decks.flatMap(deck => deck.cards);
  }

  function currentPomodoroState() {
    if (S.pomodoro && typeof S.pomodoro.getState === 'function') return S.pomodoro.getState();
    return { mode: 'work', remaining: 25 * 60000, total: 25 * 60000, running: false, todayCount: 0 };
  }

  function formatClock(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function emptyState({ icon, title, text, action, actionLabel, compact = true }) {
    return `
      <div class="empty-state${compact ? ' empty-state--compact' : ''}">
        <div class="empty-icon">${S.icon(icon)}</div>
        <p class="empty-title">${escapeHtml(title)}</p>
        <p>${escapeHtml(text)}</p>
        ${action ? `<button type="button" class="btn small" data-dashboard-action="${action}">${S.icon(action === 'new-task' || action === 'new-note' || action === 'new-exam' ? 'plus' : 'arrow-right')}${escapeHtml(actionLabel)}</button>` : ''}
      </div>`;
  }

  function statCard({ label, value, unit = '', icon, tone = '', meta, metaTone = '' }) {
    return `
      <article class="card stat-card">
        <div class="stat-top">
          <span class="stat-label">${escapeHtml(label)}</span>
          <span class="stat-icon${tone ? ' stat-icon--' + tone : ''}">${S.icon(icon)}</span>
        </div>
        <div class="stat-value">${escapeHtml(value)}${unit ? `<small>${escapeHtml(unit)}</small>` : ''}</div>
        <div class="stat-meta${metaTone ? ' stat-meta--' + metaTone : ''}">${escapeHtml(meta)}</div>
      </article>`;
  }

  function taskRowMarkup(task, now) {
    const dueInfo = S.fmt.due(task.due, false, now);
    const overdue = dueInfo.overdue;
    const subject = S.subjectTag(task.subjectId, '');
    const priority = `<span class="priority priority--${escapeHtml(task.priority)}">${escapeHtml(S.labels.priority[task.priority])}</span>`;
    return `
      <div class="dash-task${overdue ? ' is-overdue' : ''}" data-dashboard-task="${escapeHtml(task.id)}">
        <button type="button" class="task-check" data-dashboard-action="toggle-task" data-task-id="${escapeHtml(task.id)}" aria-label="Отметить задание «${escapeHtml(task.title)}» выполненным" aria-pressed="false">${S.icon('check')}</button>
        <div class="dash-task-body">
          <button type="button" class="dash-task-title" data-dashboard-action="edit-task" data-task-id="${escapeHtml(task.id)}">${escapeHtml(task.title)}</button>
          <div class="dash-task-meta">${subject}${priority}</div>
        </div>
        <span class="due-chip due-chip--${dueInfo.tone}">${S.icon('clock')}${escapeHtml(dueInfo.text)}</span>
      </div>`;
  }

  function deadlineMarkup(task, now) {
    const dueInfo = S.fmt.due(task.due, false, now);
    const subject = S.subjectTag(task.subjectId, '');
    return `
      <button type="button" class="deadline-item" data-dashboard-action="edit-task" data-task-id="${escapeHtml(task.id)}">
        <span class="deadline-item-body">
          <span class="deadline-item-title">${escapeHtml(task.title)}</span>
          <span class="deadline-item-meta">${subject}<span class="priority priority--${escapeHtml(task.priority)}">${escapeHtml(S.labels.priority[task.priority])}</span></span>
        </span>
        <span class="due-chip due-chip--${dueInfo.tone}">${S.icon('clock')}${escapeHtml(dueInfo.text)}</span>
      </button>`;
  }

  function focusMarkup(state) {
    const mode = S.labels.mode[state.mode] || state.mode;
    const total = state.total || 1;
    const remaining = Math.max(0, Math.min(state.remaining, state.total));
    const pct = Math.max(0, Math.min(100, ((total - remaining) / total) * 100));
    const ringColor = state.mode === 'short' ? 'var(--success)' : state.mode === 'long' ? 'var(--warning)' : 'var(--accent)';
    let status = 'Готовы начать';
    if (state.running) status = state.mode === 'work' ? 'Идёт фокус' : 'Перерыв';
    else if (state.remaining < state.total) status = 'Таймер на паузе';
    const label = state.running ? 'Пауза' : state.remaining < state.total ? 'Продолжить' : 'Старт';
    const iconName = state.running ? 'pause' : 'play';
    const sessions = state.todayCount || 0;
    return `
      <div class="focus-widget">
        <div class="focus-ring" id="dashFocusRing" style="--focus-progress:${pct.toFixed(2)};--focus-color:${ringColor}">
          <span id="dashFocusTime">${formatClock(state.remaining)}</span>
        </div>
        <div class="focus-info">
          <span class="badge badge--accent" id="dashFocusMode">${escapeHtml(mode)}</span>
          <span class="focus-status" id="dashFocusStatus">${escapeHtml(status)}</span>
          <span class="focus-count" id="dashFocusCount">Сегодня: ${sessions} ${S.fmt.plural(sessions, 'сессия', 'сессии', 'сессий')}</span>
        </div>
      </div>
      <div class="focus-actions">
        <button type="button" class="btn primary small" id="dashFocusToggle" data-dashboard-action="pomo-toggle">${S.icon(iconName)}<span>${label}</span></button>
        <button type="button" class="btn ghost small" id="dashFocusReset" data-dashboard-action="pomo-reset">${S.icon('rotate')}Сброс</button>
      </div>`;
  }

  function updateFocusWidget(state) {
    if (!state) return;
    const ring = $('#dashFocusRing');
    if (!ring) return;
    const total = state.total || 1;
    const remaining = Math.max(0, Math.min(state.remaining, state.total));
    const pct = Math.max(0, Math.min(100, ((total - remaining) / total) * 100));
    ring.style.setProperty('--focus-progress', pct.toFixed(2));
    ring.style.setProperty('--focus-color', state.mode === 'short' ? 'var(--success)' : state.mode === 'long' ? 'var(--warning)' : 'var(--accent)');
    const time = $('#dashFocusTime');
    if (time) time.textContent = formatClock(state.remaining);
    const mode = $('#dashFocusMode');
    if (mode) mode.textContent = S.labels.mode[state.mode] || state.mode;
    const status = $('#dashFocusStatus');
    if (status) {
      let text = 'Готовы начать';
      if (state.running) text = state.mode === 'work' ? 'Идёт фокус' : 'Перерыв';
      else if (state.remaining < state.total) text = 'Таймер на паузе';
      status.textContent = text;
    }
    const count = $('#dashFocusCount');
    if (count) {
      const sessions = state.todayCount || 0;
      count.textContent = `Сегодня: ${sessions} ${S.fmt.plural(sessions, 'сессия', 'сессии', 'сессий')}`;
    }
    const toggle = $('#dashFocusToggle');
    if (toggle) {
      const label = state.running ? 'Пауза' : state.remaining < state.total ? 'Продолжить' : 'Старт';
      toggle.innerHTML = `${S.icon(state.running ? 'pause' : 'play')}<span>${label}</span>`;
    }
  }

  function renderHero(now, context) {
    const name = store.data.profile.name;
    const date = $('#dashDate');
    if (date) date.textContent = S.fmt.dateLong(now);
    const greeting = $('#dashGreeting');
    if (greeting) greeting.textContent = S.fmt.greeting(name, now);
    const summary = $('#dashSummary');
    if (summary) summary.textContent = context.summary;
    const ring = $('#dashHeroRing');
    if (ring) ring.style.strokeDashoffset = String(HERO_RING * (1 - context.heroPct / 100));
    const ringValue = $('#dashHeroRingValue');
    if (ringValue) ringValue.textContent = `${context.heroPct}%`;
    const ringCount = $('#dashHeroRingCount');
    if (ringCount) ringCount.textContent = `${context.completedToday} из ${context.planTotal}`;
    const ringNote = $('#dashHeroRingNote');
    if (ringNote) ringNote.textContent = context.heroNote;
  }

  function renderTodayPanel(now, context) {
    const panel = $('#dashTodayPanel');
    if (!panel) return;
    const tasks = activeTasks().filter(task => task.due && new Date(task.due).getTime() <= S.date.endOfDay(now).getTime()).sort((a, b) => {
      const aOver = isOverdue(a, now.getTime()) ? 0 : 1;
      const bOver = isOverdue(b, now.getTime()) ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;
      return new Date(a.due) - new Date(b.due);
    });
    let body;
    if (tasks.length) {
      body = `<div class="dash-task-list">${tasks.slice(0, 5).map(task => taskRowMarkup(task, now)).join('')}</div>`;
    } else if (!store.data.tasks.length) {
      body = emptyState({
        icon: 'tasks',
        title: 'Пока нет заданий',
        text: 'Добавьте первое домашнее задание — Study Hub соберёт план на день и напомнит о сроке.',
        action: 'new-task',
        actionLabel: 'Добавить задание'
      });
    } else if (context.completedToday > 0) {
      body = `<div class="empty-state empty-state--compact"><div class="empty-icon empty-icon--success">${S.icon('check')}</div><p class="empty-title">На сегодня всё выполнено</p><p>${context.activeDueSoon ? `Осталось ${context.activeDueSoon} ${S.fmt.plural(context.activeDueSoon, 'задача', 'задачи', 'задач')}.` : 'Отличная работа! Можно отдохнуть или повторить карточки.'}</p></div>`;
    } else {
      body = emptyState({ icon: 'clock', title: 'На сегодня дедлайнов нет', text: 'Хорошее время для заметок, карточек или подготовки к экзаменам.' });
    }
    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>Задания на сегодня</h2><p>${tasks.length ? `Активные задачи до конца дня${context.completedToday ? ` · выполнено сегодня: ${context.completedToday}` : ''}` : 'Дедлайны на сегодня и просроченные'}</p></div>
        <a class="text-link" href="#tasks">Все задания ${S.icon('arrow-right')}</a>
      </div>
      ${body}`;
  }

  function renderDeadlinesPanel(now) {
    const panel = $('#dashDeadlinesPanel');
    if (!panel) return;
    const endToday = S.date.endOfDay(now).getTime();
    const tasks = activeTasks().filter(task => task.due && new Date(task.due).getTime() > endToday)
      .sort((a, b) => new Date(a.due) - new Date(b.due));
    const body = tasks.length
      ? `<div class="deadline-list">${tasks.slice(0, 4).map(task => deadlineMarkup(task, now)).join('')}</div>`
      : emptyState({
        icon: 'calendar',
        title: tasks.length || activeTasks().length ? 'Ближайших дедлайнов нет' : 'Пока нечего планировать',
        text: tasks.length || activeTasks().length ? 'Все активные задания уже в плане на сегодня.' : 'Добавьте задание со сроком — оно появится здесь и в уведомлениях.',
        action: tasks.length || activeTasks().length ? null : 'new-task',
        actionLabel: 'Добавить задание'
      });
    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>Ближайшие дедлайны</h2><p>Следующие сроки после сегодняшнего дня</p></div>
        <a class="text-link" href="#tasks">Все задания ${S.icon('arrow-right')}</a>
      </div>
      ${body}`;
  }

  function renderProgressPanel(now) {
    const panel = $('#dashProgressPanel');
    if (!panel) return;
    const tasks = store.data.tasks;
    const doneTasks = tasks.filter(task => task.status === 'done').length;
    const tasksPct = tasks.length ? Math.round((doneTasks / tasks.length) * 100) : 0;
    const cards = flatCards();
    const cardProgress = S.srs.progress(cards, now.getTime());
    const topics = store.data.exams.flatMap(exam => exam.topics);
    const topicsDone = topics.filter(topic => topic.done).length;
    const topicsPct = topics.length ? Math.round((topicsDone / topics.length) * 100) : 0;
    const week = store.weekStats(7, now);
    const maxScore = Math.max(1, ...week.map(day => day.score));
    const totals = week.reduce((acc, day) => {
      acc.focus += day.focusMinutes;
      acc.cards += day.cardsReviewed;
      acc.tasks += day.tasksDone;
      acc.score += day.score;
      return acc;
    }, { focus: 0, cards: 0, tasks: 0, score: 0 });
    const todayKey = S.date.key(now);
    const bars = week.map(day => {
      const isToday = day.key === todayKey;
      const height = day.score > 0 ? Math.max(8, Math.round((day.score / maxScore) * 100)) : 0;
      const parts = [];
      if (day.tasksDone) parts.push(`${day.tasksDone} ${S.fmt.plural(day.tasksDone, 'задание', 'задания', 'заданий')}`);
      if (day.cardsReviewed) parts.push(`${day.cardsReviewed} ${S.fmt.plural(day.cardsReviewed, 'карточка', 'карточки', 'карточек')}`);
      if (day.focusMinutes) parts.push(`${day.focusMinutes} мин фокуса`);
      if (day.notesEdited) parts.push(`${day.notesEdited} ${S.fmt.plural(day.notesEdited, 'заметка', 'заметки', 'заметок')}`);
      const tooltip = `${S.fmt.dateLong(day.date)}: ${parts.length ? parts.join(', ') : 'нет активности'}`;
      return `
        <div class="week-day${isToday ? ' is-today' : ''}" title="${escapeHtml(tooltip)}">
          <div class="week-bar-track"><span class="week-bar${day.score ? '' : ' is-zero'}" style="height:${height}%"></span></div>
          <span class="week-day-label">${escapeHtml(S.fmt.weekdayShort(day.date))}</span>
        </div>`;
    }).join('');
    const range = `${S.fmt.dateShort(week[0].date)} — ${S.fmt.dateShort(week[week.length - 1].date)}`;
    const chartLabel = `Активность за 7 дней: ${totals.tasks} заданий, ${totals.cards} карточек, ${totals.focus} минут фокуса`;
    const totalLabel = (value, unit) => `<strong>${escapeHtml(value)}</strong> <span>${unit}</span>`;

    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>Прогресс учёбы</h2><p>Главное за неделю и общий путь по всем предметам</p></div>
      </div>
      <div class="progress-metrics">
        <div class="progress-metric">
          <div class="progress-metric-top"><span>Домашние задания</span><strong>${doneTasks} / ${tasks.length}</strong></div>
          <div class="progress" role="progressbar" aria-label="Выполнено домашних заданий" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${tasksPct}"><span style="width:${tasksPct}%"></span></div>
        </div>
        <div class="progress-metric">
          <div class="progress-metric-top"><span>Карточки</span><strong>${cardProgress.studied} / ${cardProgress.total}</strong></div>
          <div class="progress" role="progressbar" aria-label="Изучено карточек" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cardProgress.studiedPct}"><span style="width:${cardProgress.studiedPct}%"></span></div>
        </div>
        <div class="progress-metric">
          <div class="progress-metric-top"><span>Темы экзаменов</span><strong>${topicsDone} / ${topics.length}</strong></div>
          <div class="progress" role="progressbar" aria-label="Изучено тем экзаменов" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${topicsPct}"><span style="width:${topicsPct}%"></span></div>
        </div>
      </div>
      <div class="week-chart">
        <div class="week-chart-head"><span>Активность за 7 дней</span><span>${escapeHtml(range)}</span></div>
        <div class="week-bars" role="img" aria-label="${escapeHtml(chartLabel)}">${bars}</div>
        <div class="week-totals">
          <div class="week-total">${totalLabel(totals.focus, S.fmt.plural(totals.focus, 'минута', 'минуты', 'минут') + ' фокуса')}</div>
          <div class="week-total">${totalLabel(totals.cards, S.fmt.plural(totals.cards, 'карточка', 'карточки', 'карточек'))}</div>
          <div class="week-total">${totalLabel(totals.tasks, S.fmt.plural(totals.tasks, 'задание', 'задания', 'заданий'))}</div>
        </div>
        ${totals.score === 0 ? '<p class="field-hint" style="margin-top:10px">Начните с Pomodoro или карточек — активность появится в графике.</p>' : ''}
      </div>`;
  }

  function renderExamsPanel(now) {
    const panel = $('#dashExamsPanel');
    if (!panel) return;
    const upcoming = store.data.exams.map(exam => {
      const date = S.date.fromKey(exam.date);
      return { exam, days: date ? S.date.dayDiff(now, date) : 9999, date };
    }).filter(item => item.days >= 0).sort((a, b) => a.days - b.days);
    let body;
    if (upcoming.length) {
      body = `<div class="exam-mini-list">${upcoming.slice(0, 2).map(({ exam, days, date }) => {
        const total = exam.topics.length;
        const done = exam.topics.filter(topic => topic.done).length;
        const pct = total ? Math.round((done / total) * 100) : 0;
        const badgeClass = days === 0 ? ' is-today' : days <= 7 ? ' is-soon' : '';
        const badgeText = days === 0 ? 'Сегодня' : `через ${days} ${S.fmt.plural(days, 'день', 'дня', 'дней')}`;
        return `
          <a class="exam-mini" href="#exams">
            <div class="exam-mini-head">
              ${S.subjectTag(exam.subjectId, 'Без предмета')}
              <span class="exam-days${badgeClass}">${escapeHtml(badgeText)}</span>
            </div>
            <span class="exam-mini-title">${escapeHtml(exam.title)}</span>
            <div class="exam-mini-meta"><span>${escapeHtml(date ? S.fmt.dateFull(date) : exam.date)}</span><span>${done} / ${total} тем</span></div>
            <div class="progress"><span style="width:${pct}%"></span></div>
          </a>`;
      }).join('')}</div>`;
    } else {
      body = emptyState({
        icon: 'exams',
        title: 'Активных экзаменов нет',
        text: 'Добавьте дату экзамена и темы — Study Hub покажет обратный отсчёт и прогресс подготовки.',
        action: 'new-exam',
        actionLabel: 'Добавить экзамен'
      });
    }
    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>Активные экзамены</h2><p>Обратный отсчёт до ближайших дат</p></div>
        <a class="text-link" href="#exams">Все ${S.icon('arrow-right')}</a>
      </div>
      ${body}`;
  }

  function renderFocusPanel() {
    const panel = $('#dashPomodoroPanel');
    if (!panel) return;
    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>Быстрый фокус</h2><p>Pomodoro запускается прямо с панели</p></div>
        <a class="text-link" href="#pomodoro">Таймер ${S.icon('arrow-right')}</a>
      </div>
      ${focusMarkup(currentPomodoroState())}`;
  }

  function renderNotesPanel() {
    const panel = $('#dashNotesPanel');
    if (!panel) return;
    const notes = store.data.notes.slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 3);
    const body = notes.length
      ? `<div class="note-mini-list">${notes.map(note => {
        const subject = S.getSubject(note.subjectId);
        const metaParts = [note.category || (subject ? subject.name : 'Без предмета'), S.fmt.relative(note.updatedAt)];
        return `
          <a class="note-mini" href="#notes/${encodeURIComponent(note.id)}">
            <span class="note-mini-icon">${S.icon('notes')}</span>
            <span class="note-mini-body">
              <span class="note-mini-title">${escapeHtml(note.title || 'Без названия')}</span>
              <span class="note-mini-meta">${escapeHtml(metaParts.join(' · '))}</span>
            </span>
            ${S.icon('chevron-right')}
          </a>`;
      }).join('')}</div>`
      : emptyState({
        icon: 'notes',
        title: 'Пока нет заметок',
        text: 'Начните конспект, план или список правил — всё сохранится автоматически.',
        action: 'new-note',
        actionLabel: 'Создать заметку'
      });
    panel.innerHTML = `
      <div class="panel-head">
        <div><h2>Последние заметки</h2><p>Быстрый возврат к конспектам</p></div>
        <a class="text-link" href="#notes">Все ${S.icon('arrow-right')}</a>
      </div>
      ${body}`;
  }

  function computeContext(now) {
    const tasks = store.data.tasks;
    const active = activeTasks();
    const nowMs = now.getTime();
    const endToday = S.date.endOfDay(now).getTime();
    const todayKey = S.date.key(now);
    const activeDueSoon = active.filter(task => task.due && new Date(task.due).getTime() <= endToday);
    const overdueActive = active.filter(task => isOverdue(task, nowMs));
    const completedToday = tasks.filter(task => task.completedAt && S.date.key(task.completedAt) === todayKey).length;
    const planTotal = activeDueSoon.length + completedToday;
    const heroPct = planTotal ? Math.round((completedToday / planTotal) * 100) : 0;
    let heroNote;
    if (!planTotal) heroNote = tasks.length ? 'На сегодня дедлайнов нет' : 'План появится, когда вы добавите задания';
    else if (completedToday === planTotal) heroNote = 'Все задачи на сегодня выполнены';
    else if (overdueActive.length) heroNote = `Осталось ${activeDueSoon.length} ${S.fmt.plural(activeDueSoon.length, 'задача', 'задачи', 'задач')} · просрочено ${overdueActive.length}`;
    else heroNote = `Осталось ${activeDueSoon.length} ${S.fmt.plural(activeDueSoon.length, 'задача', 'задачи', 'задач')}`;

    let summary;
    if (!tasks.length) summary = 'Пока пусто. Добавьте первое задание — Study Hub соберёт план на день и напомнит о сроках.';
    else if (!activeDueSoon.length && !completedToday) summary = 'На сегодня дедлайнов нет. Хорошее время для заметок, карточек или подготовки к экзаменам.';
    else if (!activeDueSoon.length) summary = 'Все задачи на сегодня выполнены — отличная работа!';
    else if (overdueActive.length) summary = `В фокусе ${activeDueSoon.length} ${S.fmt.plural(activeDueSoon.length, 'задача', 'задачи', 'задач')} на сегодня, просрочено: ${overdueActive.length}. Начните с самого срочного.`;
    else summary = `На сегодня осталось ${activeDueSoon.length} ${S.fmt.plural(activeDueSoon.length, 'задача', 'задачи', 'задач')}${completedToday ? `, уже выполнено ${completedToday}` : ''}.`;

    const cards = flatCards();
    const cardProgress = S.srs.progress(cards, nowMs);
    const dueDecks = store.data.decks.filter(deck => deck.cards.some(card => card.srs.due <= nowMs)).length;
    const streak = store.currentStreak(now);
    const todayStats = store.statsForDay(now);

    return {
      tasks,
      active,
      activeDueSoon,
      overdueActive,
      completedToday,
      planTotal,
      heroPct,
      heroNote,
      summary,
      cardProgress,
      dueDecks,
      streak,
      todayStats
    };
  }

  function render() {
    const dashboard = $('#dashboard');
    if (!dashboard) return;
    const now = new Date();
    const context = computeContext(now);
    const tasks = context.tasks;
    const doneTasks = tasks.filter(task => task.status === 'done').length;
    const remainingTasks = tasks.length - doneTasks;
    const cards = flatCards();
    const cardProgress = context.cardProgress;

    renderHero(now, context);

    const stats = $('#dashStats');
    if (stats) {
      const activeMeta = tasks.length ? `Выполнено ${doneTasks} из ${tasks.length}` : 'Добавьте первое задание';
      let todayMeta;
      if (context.overdueActive.length) todayMeta = `Просрочено: ${context.overdueActive.length}`;
      else if (context.activeDueSoon.length) todayMeta = context.completedToday ? `Выполнено сегодня: ${context.completedToday}` : 'Всё в срок';
      else if (context.completedToday) todayMeta = `Выполнено сегодня: ${context.completedToday}`;
      else todayMeta = 'Дедлайнов на сегодня нет';
      const cardsMeta = !cards.length
        ? 'Создайте первый набор'
        : context.dueDecks
          ? `${context.dueDecks} ${S.fmt.plural(context.dueDecks, 'набор', 'набора', 'наборов')} ${S.fmt.plural(context.dueDecks, 'ждёт', 'ждут', 'ждут')} повторения`
          : 'Всё повторено';
      const hasActivityToday = context.todayStats.active;
      const streakMeta = !context.streak
        ? 'Начните заниматься сегодня'
        : hasActivityToday ? 'Сегодня уже есть прогресс' : 'Поддержите серию сегодня';
      stats.innerHTML = [
        statCard({ label: 'Активные задания', value: remainingTasks, icon: 'tasks', tone: 'accent', meta: activeMeta }),
        statCard({
          label: 'Осталось на сегодня',
          value: context.activeDueSoon.length,
          icon: 'clock',
          tone: context.overdueActive.length ? 'danger' : 'accent',
          meta: todayMeta,
          metaTone: context.overdueActive.length ? 'danger' : (context.activeDueSoon.length === 0 && context.completedToday ? 'success' : '')
        }),
        statCard({
          label: 'Карточки к повторению',
          value: cardProgress.due,
          icon: 'cards',
          tone: cardProgress.due ? 'accent' : 'success',
          meta: cardsMeta
        }),
        statCard({
          label: 'Серия занятий',
          value: context.streak,
          unit: S.fmt.plural(context.streak, 'день', 'дня', 'дней'),
          icon: 'flame',
          tone: context.streak ? 'warning' : '',
          meta: streakMeta
        })
      ].join('');
    }

    renderTodayPanel(now, context);
    renderDeadlinesPanel(now);
    renderProgressPanel(now);
    renderExamsPanel(now);
    renderFocusPanel();
    renderNotesPanel();
  }

  function handleTaskToggle(taskId) {
    const task = store.data.tasks.find(item => item.id === taskId);
    if (!task) return;
    try {
      const next = task.status === 'done' ? 'todo' : 'done';
      store.setTaskStatus(taskId, next);
      S.ui.toast(next === 'done' ? 'Задание выполнено' : 'Задание возвращено в работу', 'success', 2000);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось изменить статус задания.', 'error');
    }
  }

  function createNoteFromDashboard() {
    if (!S.notes || typeof S.notes.create !== 'function') return;
    const note = S.notes.create();
    if (note) S.go('notes', note.id);
  }

  function bindEvents() {
    const dashboard = $('#dashboard');
    dashboard.addEventListener('click', event => {
      const action = event.target.closest('[data-dashboard-action]');
      if (!action) return;
      event.preventDefault();
      const name = action.dataset.dashboardAction;
      if (name === 'new-task') {
        if (S.tasks) S.tasks.openCreate();
      } else if (name === 'new-note') {
        createNoteFromDashboard();
      } else if (name === 'new-exam') {
        if (S.exams) S.exams.openCreate();
      } else if (name === 'toggle-task') {
        handleTaskToggle(action.dataset.taskId);
      } else if (name === 'edit-task') {
        if (S.tasks) S.tasks.openEdit(action.dataset.taskId);
      } else if (name === 'pomo-toggle') {
        if (S.pomodoro) S.pomodoro.toggle();
      } else if (name === 'pomo-reset') {
        if (S.pomodoro) S.pomodoro.reset();
      }
    });

    S.on('study:changed', () => { render(); });
    S.on('pomodoro:change', state => { updateFocusWidget(state); });
    S.on('route', route => {
      if (route.view === 'dashboard') render();
    });
    setInterval(() => {
      if (!document.hidden && S.currentView === 'dashboard') render();
    }, 60000);
  }

  S.modules.push(() => {
    if (!$('#dashboard')) return;
    render();
    bindEvents();
  });
})(window.STB);
