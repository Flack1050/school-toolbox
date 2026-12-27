/* Flashcards: наборы, редактор карточек, переворот и интервальное повторение */
(function (S) {
  'use strict';

  const { $, escapeHtml } = S;
  const store = S.store;

  const state = {
    viewing: 'overview',
    deckId: null,
    queue: [],
    index: 0,
    revealed: false,
    counts: { again: 0, hard: 0, good: 0, easy: 0 },
    answered: 0,
    complete: false,
    forceAll: false
  };

  let suppressEvents = 0;

  const RATING_LABELS = { again: 'Не знаю', hard: 'Сложно', good: 'Хорошо', easy: 'Легко' };

  function deckById(id) {
    return store.data.decks.find(deck => deck.id === id) || null;
  }

  function pluralDays(count) {
    return `${count} ${S.fmt.plural(count, 'день', 'дня', 'дней')}`;
  }

  function updateRouteParam(id) {
    if (S.currentView !== 'flashcards') return;
    const target = '#flashcards' + (id ? '/' + encodeURIComponent(id) : '');
    if (location.hash !== target) history.replaceState(null, '', target);
    S.currentParam = id || null;
  }

  function overallStats(decks) {
    const now = Date.now();
    const allCards = decks.flatMap(deck => deck.cards);
    const progress = S.srs.progress(allCards, now);
    return {
      decks: decks.length,
      cards: progress.total,
      due: progress.due,
      fresh: progress.fresh,
      studied: progress.studied,
      mastered: progress.mastered,
      masteredPct: progress.masteredPct
    };
  }

  function renderDecks() {
    const overview = $('#flashOverview');
    const study = $('#flashStudy');
    if (!overview || !study) return;
    overview.hidden = false;
    study.hidden = true;

    const decks = store.data.decks.slice().sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const stats = overallStats(decks);
    const summary = $('#flashSummary');
    summary.className = 'flash-summary summary-strip card';
    if (!decks.length) {
      summary.hidden = true;
    } else {
      summary.hidden = false;
      summary.innerHTML = `
        <div class="summary-item"><span class="summary-item-label">Наборов</span><span class="summary-item-value">${stats.decks}</span></div>
        <div class="summary-item"><span class="summary-item-label">Карточек</span><span class="summary-item-value">${stats.cards}</span></div>
        <div class="summary-item summary-item--accent"><span class="summary-item-label">К повторению</span><span class="summary-item-value">${stats.due}</span></div>
        <div class="summary-item summary-item--success" title="Освоено — карточки с интервалом повторения 21 день и больше"><span class="summary-item-label">Освоено</span><span class="summary-item-value">${stats.mastered}</span></div>`;
    }

    const grid = $('#deckGrid');
    if (!decks.length) {
      grid.innerHTML = `
        <div class="card empty-state deck-empty">
          <div class="empty-icon">${S.icon('cards')}</div>
          <p class="empty-title">Создайте первый набор карточек</p>
          <p>Добавьте вопросы и ответы по теме. Study Hub будет показывать сложные карточки чаще, а лёгкие — реже.</p>
          <button type="button" class="btn primary" data-deck-action="create">${S.icon('plus')}Новый набор</button>
        </div>`;
      return;
    }

    grid.innerHTML = decks.map(deck => {
      const progress = S.srs.progress(deck.cards, Date.now());
      const subject = S.subjectTag(deck.subjectId, 'Без предмета');
      const dueText = !progress.total
        ? 'Добавьте карточки'
        : progress.due
          ? `${progress.due} ${S.fmt.plural(progress.due, 'карточка', 'карточки', 'карточек')} к повторению`
          : 'Всё повторено';
      const studyLabel = !progress.total ? 'Нет карточек' : progress.due ? 'Учить' : 'Повторить';
      const disabled = !progress.total ? ' disabled' : '';
      const action = progress.due ? 'study' : 'study-all';
      const sub = `${progress.fresh ? progress.fresh + ' новых · ' : ''}освоено ${progress.mastered} из ${progress.total}`;
      return `
        <article class="card deck-card" data-deck-id="${escapeHtml(deck.id)}">
          <div class="deck-card-top">
            ${subject}
            <div class="deck-actions">
              <button type="button" class="icon-btn" data-deck-action="edit" aria-label="Редактировать набор «${escapeHtml(deck.title)}»" title="Редактировать">${S.icon('edit')}</button>
              <button type="button" class="icon-btn deck-delete" data-deck-action="delete" aria-label="Удалить набор «${escapeHtml(deck.title)}»" title="Удалить">${S.icon('trash')}</button>
            </div>
          </div>
          <h2 class="deck-title">${escapeHtml(deck.title)}</h2>
          ${deck.description ? `<p class="deck-desc">${escapeHtml(deck.description)}</p>` : ''}
          <div class="deck-progress">
            <div class="deck-progress-head"><span>Изучено</span><strong>${progress.studied} / ${progress.total}</strong></div>
            <div class="progress" role="progressbar" aria-label="Изучено карточек" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.studiedPct}"><span style="width:${progress.studiedPct}%"></span></div>
          </div>
          <div class="deck-footer">
            <div class="deck-due"><strong>${dueText}</strong><span>${sub}</span></div>
            <button type="button" class="btn primary small" data-deck-action="${action}"${disabled}>${S.icon('play')}${studyLabel}</button>
          </div>
        </article>`;
    }).join('');
  }

  function intervalHint(card, rating, now) {
    if (rating === 'again') return 'ещё раз в сессии';
    const preview = S.srs.preview(card, rating, now);
    return `через ${pluralDays(Math.max(1, preview.interval))}`;
  }

  function cardFrontBackMarkup(card, revealed) {
    return `
      <div class="flashcard-wrap">
        <div class="flashcard${revealed ? ' is-flipped' : ''}" id="studyCard" role="button" tabindex="0" aria-label="${revealed ? 'Ответ. Нажмите, чтобы вернуться к вопросу' : 'Вопрос. Нажмите, чтобы увидеть ответ'}">
          <div class="flashcard-inner">
            <div class="flash-face flash-front" aria-hidden="${revealed}">
              <span class="flash-side-label">Вопрос</span>
              <div class="flash-text">${escapeHtml(card.front)}</div>
              <span class="flash-hint">Нажмите, чтобы увидеть ответ <kbd>Пробел</kbd></span>
            </div>
            <div class="flash-face flash-back" aria-hidden="${!revealed}">
              <span class="flash-side-label">Ответ</span>
              <div class="flash-text">${escapeHtml(card.back)}</div>
              <span class="flash-hint">Нажмите, чтобы вернуться к вопросу</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  function summaryMarkup(deck) {
    const cards = deck.cards.length;
    const counts = Object.entries(state.counts).filter(([rating, count]) => count > 0);
    const started = state.answered > 0;
    let title;
    let text;
    let iconName = 'check';
    if (!cards) {
      title = 'В наборе пока нет карточек';
      text = 'Добавьте карточки через редактирование набора — и можно будет учить их в любом удобном темпе.';
      iconName = 'cards';
    } else if (!started) {
      title = 'На сегодня всё повторено';
      text = 'В этом наборе нет карточек, которые пора повторить. Загляните позже или потренируйтесь досрочно.';
    } else {
      const answered = state.answered;
      title = 'Сессия завершена';
      text = `Вы оценили ${answered} ${S.fmt.plural(answered, 'карточку', 'карточки', 'карточек')}. Следующие повторения уже запланированы — сложные вернутся раньше.`;
    }
    const chips = counts.map(([rating, count]) => `<span class="study-rating-chip">${RATING_LABELS[rating]}: <strong>${count}</strong></span>`).join('');
    const progress = S.srs.progress(deck.cards, Date.now());
    const practiceButton = cards
      ? `<button type="button" class="btn" data-study-action="practice">${S.icon('rotate')}Повторить все досрочно</button>`
      : '';
    return `
      <div class="study-shell">
        <h1 class="sr-only">Карточки — режим обучения</h1>
        <div class="study-topbar">
          <button type="button" class="btn ghost small study-back" data-study-action="back">${S.icon('arrow-left')}К наборам</button>
          <div class="study-progress-info">
            <div class="study-progress-head"><strong>${escapeHtml(deck.title)}</strong><span>${progress.studied} из ${progress.total} изучено</span></div>
            <div class="progress"><span style="width:${progress.studiedPct}%"></span></div>
          </div>
        </div>
        <div class="card study-summary">
          <div class="study-summary-icon">${S.icon(iconName)}</div>
          <span class="eyebrow">${started ? 'Итог сессии' : 'Карточки'}</span>
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(text)}</p>
          ${chips ? `<div class="study-rating-summary">${chips}</div>` : ''}
          <div class="study-summary-actions">
            <button type="button" class="btn primary" data-study-action="back">${S.icon('arrow-left')}К наборам</button>
            ${practiceButton}
          </div>
        </div>
      </div>`;
  }

  function renderStudy() {
    const overview = $('#flashOverview');
    const study = $('#flashStudy');
    const deck = deckById(state.deckId);
    if (!overview || !study) return;
    if (!deck) {
      showOverview();
      return;
    }
    overview.hidden = true;
    study.hidden = false;

    const complete = state.complete || state.index >= state.queue.length;
    if (complete) {
      state.complete = true;
      study.innerHTML = summaryMarkup(deck);
      return;
    }

    const card = deck.cards.find(item => item.id === state.queue[state.index]);
    if (!card) {
      state.index += 1;
      renderStudy();
      return;
    }
    const total = state.queue.length;
    const pct = total ? Math.min(100, Math.round((state.index / total) * 100)) : 0;
    const now = Date.now();
    const ratings = ['again', 'hard', 'good', 'easy'].map(rating => `
      <button type="button" class="rating-btn rating-btn--${rating}" data-study-action="rate" data-rating="${rating}">
        <span>${RATING_LABELS[rating]}</span>
        <small>${escapeHtml(rating === 'again' ? 'ещё раз' : intervalHint(card, rating, now).replace('через ', ''))}</small>
      </button>`).join('');

    study.innerHTML = `
      <div class="study-shell">
        <h1 class="sr-only">Карточки — режим обучения</h1>
        <div class="study-topbar">
          <button type="button" class="btn ghost small study-back" data-study-action="back">${S.icon('arrow-left')}К наборам</button>
          <div class="study-progress-info">
            <div class="study-progress-head"><strong>${escapeHtml(deck.title)}</strong><span>${state.index} из ${total}</span></div>
            <div class="progress" role="progressbar" aria-label="Прогресс сессии" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
          </div>
        </div>
        <div class="study-stage">
          ${cardFrontBackMarkup(card, false)}
          <div class="study-controls">
            <div class="reveal-wrap" id="studyReveal">
              <button type="button" class="btn primary btn-lg" data-study-action="reveal">Показать ответ</button>
              <span class="study-key-hint"><kbd>Пробел</kbd> перевернуть карточку</span>
            </div>
            <div class="rating-controls" id="studyRatings" hidden>${ratings}</div>
          </div>
        </div>
      </div>`;
  }

  function startStudy(deckId, options = {}) {
    const deck = deckById(deckId);
    if (!deck) {
      S.ui.toast('Набор карточек не найден.', 'error');
      updateRouteParam(null);
      showOverview({ updateUrl: false });
      return;
    }
    const now = Date.now();
    let cards = deck.cards.slice().sort((a, b) => a.srs.due - b.srs.due);
    if (!options.forceAll) cards = cards.filter(card => card.srs.due <= now);
    state.viewing = 'study';
    state.deckId = deckId;
    state.queue = cards.map(card => card.id);
    state.index = 0;
    state.revealed = false;
    state.counts = { again: 0, hard: 0, good: 0, easy: 0 };
    state.answered = 0;
    state.complete = state.queue.length === 0;
    state.forceAll = Boolean(options.forceAll);
    if (!options.fromRoute) updateRouteParam(deckId);
    renderStudy();
    window.scrollTo(0, 0);
  }

  function showOverview(options = {}) {
    state.viewing = 'overview';
    state.deckId = null;
    state.queue = [];
    state.index = 0;
    state.revealed = false;
    state.complete = false;
    state.answered = 0;
    if (options.updateUrl !== false) updateRouteParam(null);
    renderDecks();
  }

  function toggleReveal(forceState) {
    const card = $('#studyCard');
    if (!card) return;
    const next = typeof forceState === 'boolean' ? forceState : !state.revealed;
    state.revealed = next;
    card.classList.toggle('is-flipped', next);
    card.setAttribute('aria-label', next ? 'Ответ. Нажмите, чтобы вернуться к вопросу' : 'Вопрос. Нажмите, чтобы увидеть ответ');
    const front = card.querySelector('.flash-front');
    const back = card.querySelector('.flash-back');
    if (front) front.setAttribute('aria-hidden', String(next));
    if (back) back.setAttribute('aria-hidden', String(!next));
    const reveal = $('#studyReveal');
    const ratings = $('#studyRatings');
    if (reveal) reveal.hidden = next;
    if (ratings) ratings.hidden = !next;
  }

  function rateCard(rating) {
    if (!state.revealed || !state.deckId) return;
    if (!store.srs.RATINGS.includes(rating)) return;
    const deck = deckById(state.deckId);
    if (!deck) { showOverview(); return; }
    const cardId = state.queue[state.index];
    if (!cardId) return;
    suppressEvents += 1;
    try {
      store.reviewCard(state.deckId, cardId, rating);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось сохранить оценку карточки.', 'error');
      return;
    } finally {
      suppressEvents -= 1;
    }
    state.counts[rating] += 1;
    state.answered += 1;
    if (rating === 'again') state.queue.push(cardId);
    state.index += 1;
    state.revealed = false;
    if (state.index >= state.queue.length) {
      state.complete = true;
    }
    renderStudy();
  }

  function deckRowMarkup(card, index) {
    const id = card && card.id ? ` data-card-id="${escapeHtml(card.id)}"` : '';
    return `
      <div class="deck-edit-row" data-card-row${id}>
        <span class="deck-row-num">${index}</span>
        <label class="deck-row-field">
          <span class="sr-only">Вопрос ${index}</span>
          <textarea data-card-front rows="2" maxlength="1000" placeholder="Вопрос" aria-label="Вопрос ${index}">${escapeHtml(card ? card.front : '')}</textarea>
        </label>
        <label class="deck-row-field">
          <span class="sr-only">Ответ ${index}</span>
          <textarea data-card-back rows="2" maxlength="5000" placeholder="Ответ" aria-label="Ответ ${index}">${escapeHtml(card ? card.back : '')}</textarea>
        </label>
        <button type="button" class="icon-btn" data-remove-card aria-label="Удалить карточку ${index}" title="Удалить карточку">${S.icon('x')}</button>
      </div>`;
  }

  function refreshDeckRows(rowsElement) {
    const rows = Array.from(rowsElement.querySelectorAll('[data-card-row]'));
    rows.forEach((row, index) => {
      const number = index + 1;
      const num = row.querySelector('.deck-row-num');
      if (num) num.textContent = String(number);
      const front = row.querySelector('[data-card-front]');
      const back = row.querySelector('[data-card-back]');
      const remove = row.querySelector('[data-remove-card]');
      if (front) {
        front.setAttribute('aria-label', `Вопрос ${number}`);
        front.placeholder = 'Вопрос';
      }
      if (back) {
        back.setAttribute('aria-label', `Ответ ${number}`);
        back.placeholder = 'Ответ';
      }
      if (remove) {
        remove.setAttribute('aria-label', `Удалить карточку ${number}`);
        remove.title = 'Удалить карточку';
      }
    });
    const count = $('#deckCardCount');
    if (count) count.textContent = String(rows.length);
  }

  function openDeckModal(deckId = null) {
    const existing = deckId ? deckById(deckId) : null;
    if (deckId && !existing) {
      S.ui.toast('Набор не найден — возможно, он уже удалён.', 'error');
      return;
    }
    const isEdit = Boolean(existing);
    const value = existing || { title: '', description: '', subjectId: '', cards: [] };
    const initialCards = value.cards && value.cards.length ? value.cards : [{ front: '', back: '' }];
    const rows = initialCards.map((card, index) => deckRowMarkup(card, index + 1)).join('');
    const content = `
      <form class="deck-form" id="deckForm" novalidate>
        <div class="form-grid">
          <div class="field span-2">
            <label for="deckTitle">Название набора</label>
            <input type="text" id="deckTitle" maxlength="120" autocomplete="off" placeholder="Например, Даты по истории" value="${escapeHtml(value.title)}">
          </div>
          <div class="field">
            <label for="deckSubject">Предмет</label>
            <select id="deckSubject">${['<option value="">Без предмета</option>'].concat(store.data.subjects.map(subject => `<option value="${escapeHtml(subject.id)}"${subject.id === value.subjectId ? ' selected' : ''}>${escapeHtml(subject.name)}</option>`)).join('')}</select>
          </div>
          <div class="field">
            <label for="deckDescription">Описание</label>
            <input type="text" id="deckDescription" maxlength="600" autocomplete="off" placeholder="Коротко о наборе" value="${escapeHtml(value.description || '')}">
          </div>
        </div>
        <div class="form-section deck-form-section">
          <div class="form-section-head">
            <div>
              <div class="form-section-title">Карточки <span class="count-pill" id="deckCardCount">${initialCards.length}</span></div>
              <p class="field-hint">Вопрос — на лицевой стороне, ответ — на обороте.</p>
            </div>
            <button type="button" class="btn small" data-deck-add-card>${S.icon('plus')}Карточка</button>
          </div>
          <div class="deck-row-labels" aria-hidden="true"><span></span><span>Вопрос</span><span>Ответ</span><span></span></div>
          <div class="deck-card-rows" data-deck-rows>${rows}</div>
          <p class="field-hint">Пустые строки игнорируются. В наборе может быть до 500 карточек.</p>
        </div>
        <p class="form-error" id="deckFormError" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="btn" data-modal-close>Отмена</button>
          <button type="submit" class="btn primary">${isEdit ? 'Сохранить набор' : 'Создать набор'}</button>
        </div>
      </form>`;

    S.ui.openModal({
      title: isEdit ? 'Редактировать набор' : 'Новый набор карточек',
      size: 'lg',
      content,
      onMount(dialog, close) {
        const form = dialog.querySelector('#deckForm');
        const rowsElement = form.querySelector('[data-deck-rows]');
        const error = form.querySelector('#deckFormError');
        const addButton = form.querySelector('[data-deck-add-card]');

        addButton.addEventListener('click', () => {
          const index = rowsElement.querySelectorAll('[data-card-row]').length + 1;
          rowsElement.insertAdjacentHTML('beforeend', deckRowMarkup(null, index));
          refreshDeckRows(rowsElement);
          const newRow = rowsElement.lastElementChild;
          const front = newRow.querySelector('[data-card-front]');
          if (front) front.focus();
          newRow.scrollIntoView({ block: 'nearest' });
        });

        rowsElement.addEventListener('click', event => {
          const remove = event.target.closest('[data-remove-card]');
          if (!remove) return;
          const row = remove.closest('[data-card-row]');
          if (!row) return;
          const rows = rowsElement.querySelectorAll('[data-card-row]');
          const index = Array.from(rows).indexOf(row);
          row.remove();
          refreshDeckRows(rowsElement);
          const remaining = rowsElement.querySelectorAll('[data-card-row]');
          const target = remaining[Math.min(index, remaining.length - 1)];
          if (target) {
            const field = target.querySelector('[data-card-back]') || target.querySelector('[data-card-front]');
            if (field) field.focus();
          } else if (addButton) addButton.focus();
        });

        form.addEventListener('submit', event => {
          event.preventDefault();
          error.textContent = '';
          const title = form.querySelector('#deckTitle').value.trim();
          if (!title) {
            error.textContent = 'Введите название набора.';
            form.querySelector('#deckTitle').focus();
            return;
          }
          const rowsData = Array.from(rowsElement.querySelectorAll('[data-card-row]')).map(row => ({
            id: row.dataset.cardId || undefined,
            front: row.querySelector('[data-card-front]').value,
            back: row.querySelector('[data-card-back]').value
          }));
          const cards = [];
          for (const item of rowsData) {
            const front = item.front.trim();
            const back = item.back.trim();
            if (!front && !back) continue;
            if (!front || !back) {
              error.textContent = 'Заполните и вопрос, и ответ у всех карточек.';
              const incomplete = Array.from(rowsElement.querySelectorAll('[data-card-row]')).find(row => {
                const f = row.querySelector('[data-card-front]').value.trim();
                const b = row.querySelector('[data-card-back]').value.trim();
                return (f && !b) || (!f && b);
              });
              const field = incomplete && incomplete.querySelector('[data-card-front]');
              if (field) field.focus();
              return;
            }
            cards.push({ id: item.id, front, back });
          }
          if (!cards.length) {
            error.textContent = 'Добавьте хотя бы одну карточку с вопросом и ответом.';
            return;
          }
          const payload = {
            title,
            subjectId: form.querySelector('#deckSubject').value,
            description: form.querySelector('#deckDescription').value.trim(),
            cards
          };
          suppressEvents += 1;
          try {
            if (isEdit) store.updateDeck(deckId, payload);
            else store.createDeck(payload);
            close();
            S.ui.toast(isEdit ? 'Набор обновлён' : 'Набор создан', 'success', 2400);
            renderDecks();
          } catch (err) {
            error.textContent = err.message || 'Не удалось сохранить набор.';
          } finally {
            suppressEvents -= 1;
          }
        });
      }
    });
  }

  async function deleteDeck(deckId) {
    const deck = deckById(deckId);
    if (!deck) {
      renderDecks();
      return;
    }
    const count = deck.cards.length;
    const confirmed = await S.ui.confirm({
      title: 'Удалить набор?',
      message: `<p>Набор <strong>${escapeHtml(deck.title)}</strong>${count ? ` и ${count} ${S.fmt.plural(count, 'карточка', 'карточки', 'карточек')}` : ''} будут удалены. Прогресс повторения также исчезнет.</p>`,
      confirmLabel: 'Удалить',
      danger: true
    });
    if (!confirmed) return;
    suppressEvents += 1;
    try {
      store.deleteDeck(deckId);
      if (state.deckId === deckId) showOverview({ updateUrl: false });
      renderDecks();
      S.ui.toast('Набор удалён', 'success', 2400);
    } catch (error) {
      S.ui.toast(error.message || 'Не удалось удалить набор.', 'error');
    } finally {
      suppressEvents -= 1;
    }
  }

  function handleStudyAction(action, actionElement) {
    if (action === 'back') {
      showOverview();
    } else if (action === 'reveal') {
      toggleReveal(true);
    } else if (action === 'rate') {
      rateCard(actionElement.dataset.rating);
    } else if (action === 'practice') {
      if (state.deckId) startStudy(state.deckId, { forceAll: true, fromRoute: true });
    }
  }

  function handleSectionClick(event) {
    const deckAction = event.target.closest('[data-deck-action]');
    if (deckAction) {
      event.preventDefault();
      const deckId = deckAction.closest('[data-deck-id]')?.dataset.deckId || null;
      const action = deckAction.dataset.deckAction;
      if (action === 'create') openDeckModal();
      else if (action === 'edit' && deckId) openDeckModal(deckId);
      else if (action === 'delete' && deckId) deleteDeck(deckId);
      else if (action === 'study' && deckId) startStudy(deckId);
      else if (action === 'study-all' && deckId) startStudy(deckId, { forceAll: true });
      return;
    }
    const studyAction = event.target.closest('[data-study-action]');
    if (studyAction) {
      event.preventDefault();
      handleStudyAction(studyAction.dataset.studyAction, studyAction);
      return;
    }
    if (state.viewing === 'study' && event.target.closest('#studyCard')) {
      event.preventDefault();
      toggleReveal();
    }
  }

  function isTypingTarget(target) {
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function handleKeydown(event) {
    if (S.currentView !== 'flashcards' || state.viewing !== 'study') return;
    if (S.ui.isModalOpen()) return;
    const commandLayer = $('#commandLayer');
    if (commandLayer && !commandLayer.hidden) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (isTypingTarget(target)) return;
    if (event.repeat) return;
    const isInteractive = Boolean(target.closest('button, a, [role="button"]:not(.flashcard)'));
    const isCard = Boolean(target.closest('#studyCard'));
    if ((event.key === ' ' || event.key === 'Spacebar' || event.code === 'Space') && !isInteractive) {
      if (!document.querySelector('#studyCard')) return;
      event.preventDefault();
      toggleReveal();
      return;
    }
    if (event.key === 'Enter' && isCard) {
      event.preventDefault();
      toggleReveal();
      return;
    }
    if (state.revealed && ['1', '2', '3', '4'].includes(event.key)) {
      event.preventDefault();
      rateCard(['again', 'hard', 'good', 'easy'][Number(event.key) - 1]);
    }
  }

  function bindEvents() {
    const section = $('#flashcards');
    section.addEventListener('click', handleSectionClick);
    const newButton = $('#deckNewBtn');
    if (newButton) newButton.addEventListener('click', () => openDeckModal());
    document.addEventListener('keydown', handleKeydown);

    S.on('study:changed', detail => {
      if (suppressEvents) return;
      const reason = detail && detail.reason ? detail.reason : '';
      if (reason.startsWith('subject') || reason.startsWith('deck')) {
        if (state.viewing === 'overview') renderDecks();
        else if (state.viewing === 'study') {
          const deck = state.deckId ? deckById(state.deckId) : null;
          if (!deck) showOverview({ updateUrl: false });
          else renderStudy();
        }
      }
    });

    S.on('route', route => {
      if (route.view !== 'flashcards') return;
      if (route.param) {
        const deck = deckById(route.param);
        if (!deck) {
          S.ui.toast('Набор карточек не найден.', 'error');
          updateRouteParam(null);
          showOverview({ updateUrl: false });
          return;
        }
        if (state.viewing !== 'study' || state.deckId !== route.param) startStudy(route.param, { fromRoute: true });
      } else if (state.viewing === 'study') {
        showOverview({ updateUrl: false });
      } else {
        renderDecks();
      }
    });
  }

  S.modules.push(() => {
    if (!$('#flashcards')) return;
    bindEvents();
    renderDecks();
    S.flashcards = { startStudy, showOverview, openDeckModal };
  });
})(window.STB);
