/* Внутренние уведомления о дедлайнах, экзаменах и карточках к повторению */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;
  const SOON_MS = 3 * 86400000;
  const EXAM_HORIZON = 14;

  function taskNotification(task, now) {
    const dueInfo = S.fmt.due(task.due, false, now);
    const subject = S.getSubject(task.subjectId);
    return {
      tone: dueInfo.overdue ? 'danger' : dueInfo.tone === 'warning' ? 'warning' : 'accent',
      icon: dueInfo.overdue ? 'alert-triangle' : 'clock',
      title: task.title,
      meta: [subject ? subject.name : null, dueInfo.text].filter(Boolean).join(' · '),
      view: 'tasks',
      param: task.id
    };
  }

  function buildNotifications(now = new Date()) {
    const items = [];

    const upcomingTasks = store.data.tasks
      .filter(task => task.status !== 'done' && task.due && new Date(task.due).getTime() <= now.getTime() + SOON_MS)
      .sort((a, b) => new Date(a.due) - new Date(b.due));
    upcomingTasks.slice(0, 4).forEach(task => items.push(taskNotification(task, now)));
    if (upcomingTasks.length > 4) {
      const rest = upcomingTasks.length - 4;
      items.push({
        tone: 'accent',
        icon: 'tasks',
        title: `Ещё ${rest} ${S.fmt.plural(rest, 'задание', 'задания', 'заданий')} с близким сроком`,
        meta: 'Откройте список заданий, чтобы увидеть все дедлайны',
        view: 'tasks'
      });
    }

    const upcomingExams = store.data.exams
      .map(exam => {
        const date = S.date.fromKey(exam.date);
        const days = date ? S.date.dayDiff(now, date) : null;
        return { exam, days };
      })
      .filter(item => item.days !== null && item.days >= 0 && item.days <= EXAM_HORIZON)
      .sort((a, b) => a.days - b.days);
    upcomingExams.slice(0, 2).forEach(({ exam, days }) => {
      const total = exam.topics.length;
      const done = exam.topics.filter(topic => topic.done).length;
      let title;
      if (days === 0) title = `Экзамен сегодня: ${exam.title}`;
      else if (days === 1) title = `Экзамен завтра: ${exam.title}`;
      else title = `Экзамен через ${days} ${S.fmt.plural(days, 'день', 'дня', 'дней')}: ${exam.title}`;
      items.push({
        tone: days <= 1 ? 'danger' : days <= 4 ? 'warning' : 'accent',
        icon: 'exams',
        title,
        meta: total ? `Изучено ${done} из ${total} тем` : 'Темы пока не добавлены',
        view: 'exams',
        param: exam.id
      });
    });
    if (upcomingExams.length > 2) {
      const rest = upcomingExams.length - 2;
      items.push({
        tone: 'accent',
        icon: 'calendar',
        title: `Ещё ${rest} ${S.fmt.plural(rest, 'экзамен', 'экзамена', 'экзаменов')} в ближайшие две недели`,
        meta: 'Проверьте подготовку и список тем',
        view: 'exams'
      });
    }

    const nowMs = now.getTime();
    const dueCards = store.data.decks.reduce((sum, deck) => sum + deck.cards.filter(card => card.srs.due <= nowMs).length, 0);
    const decksWithDue = store.data.decks.filter(deck => deck.cards.some(card => card.srs.due <= nowMs)).length;
    if (dueCards > 0) {
      items.push({
        tone: 'accent',
        icon: 'cards',
        title: `${dueCards} ${S.fmt.plural(dueCards, 'карточка', 'карточки', 'карточек')} ${S.fmt.plural(dueCards, 'ждёт', 'ждут', 'ждут')} повторения`,
        meta: `${decksWithDue} ${S.fmt.plural(decksWithDue, 'набор', 'набора', 'наборов')} · сложные карточки вернутся раньше`,
        view: 'flashcards'
      });
    }

    return items;
  }

  function renderNotifications() {
    const panel = $('#notifyPanel');
    const list = $('#notifyList');
    const badge = $('#notifyBadge');
    const button = $('#notifyBtn');
    if (!panel || !list || !badge || !button) return;
    const items = buildNotifications();

    if (badge) {
      badge.hidden = items.length === 0;
      badge.textContent = items.length > 9 ? '9+' : String(items.length);
    }
    button.setAttribute('aria-label', items.length ? `Уведомления: ${items.length}` : 'Уведомления');

    if (!items.length) {
      list.innerHTML = `
        <div class="notify-empty">
          <div class="notify-empty-icon">${S.icon('check')}</div>
          <strong>Всё под контролем</strong>
          <p>На ближайшие дни нет дедлайнов, экзаменов и карточек к повторению.</p>
        </div>`;
      return;
    }
    list.innerHTML = items.map(item => `
      <button type="button" class="notify-item notify-item--${escapeHtml(item.tone)}" data-notify-view="${escapeHtml(item.view)}"${item.param ? ` data-notify-param="${escapeHtml(item.param)}"` : ''}>
        <span class="notify-item-icon">${S.icon(item.icon)}</span>
        <span class="notify-item-body">
          <span class="notify-item-title">${escapeHtml(item.title)}</span>
          <span class="notify-item-meta">${escapeHtml(item.meta)}</span>
        </span>
      </button>`).join('');
  }

  function setPanel(open) {
    const panel = $('#notifyPanel');
    const button = $('#notifyBtn');
    if (!panel || !button) return;
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) renderNotifications();
  }

  function closePanel() {
    setPanel(false);
  }

  S.modules.push(() => {
    if (!$('#notifyBtn')) return;
    const button = $('#notifyBtn');
    const panel = $('#notifyPanel');
    const list = $('#notifyList');
    panel.setAttribute('aria-label', 'Уведомления');

    button.addEventListener('click', event => {
      event.stopPropagation();
      setPanel(panel.hidden);
    });
    const closeButton = $('#notifyClose');
    if (closeButton) closeButton.addEventListener('click', () => {
      closePanel();
      button.focus();
    });
    list.addEventListener('click', event => {
      const item = event.target.closest('[data-notify-view]');
      if (!item) return;
      const view = item.dataset.notifyView;
      closePanel();
      if (view) S.go(view, item.dataset.notifyParam || undefined);
    });
    document.addEventListener('click', event => {
      if (panel.hidden) return;
      if (event.target.closest('.notify-wrap')) return;
      closePanel();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) {
        closePanel();
        button.focus();
      }
    });
    S.on('study:changed', () => {
      renderNotifications();
    });
    S.on('route', () => {
      if (!panel.hidden) closePanel();
    });
    setInterval(() => {
      if (!document.hidden) renderNotifications();
    }, 60000);
    renderNotifications();
    S.notifications = { close: closePanel, refresh: renderNotifications };
  });
})(window.STB);
