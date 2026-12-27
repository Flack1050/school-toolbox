/* Study Hub: модель данных, валидация, интервальное повторение и статистика.
   Все изменения проходят через этот модуль и сразу сохраняются в LocalStorage. */
(function (S) {
  'use strict';

  const KEY = 'study';
  const SCHEMA = 1;
  const DAY_MS = 86400000;
  const MINUTE_MS = 60000;
  const MAX_INTERVAL = 3650;

  const TASK_STATUSES = ['todo', 'doing', 'done'];
  const TASK_PRIORITIES = ['low', 'medium', 'high'];
  const RATINGS = ['again', 'hard', 'good', 'easy'];

  const DEFAULT_SUBJECTS = [
    { id: 'subj-math', name: 'Математика', color: '#7c8cff' },
    { id: 'subj-russian', name: 'Русский язык', color: '#f472b6' },
    { id: 'subj-english', name: 'Английский язык', color: '#34d399' },
    { id: 'subj-physics', name: 'Физика', color: '#f59e0b' },
    { id: 'subj-history', name: 'История', color: '#fb7185' },
    { id: 'subj-cs', name: 'Информатика', color: '#38bdf8' }
  ];
  const DEFAULT_CATEGORIES = ['Конспект', 'Правила', 'Словарь', 'План', 'Источник'];
  const SUBJECT_COLORS = ['#7c8cff', '#f472b6', '#34d399', '#f59e0b', '#fb7185', '#38bdf8', '#a78bfa', '#2dd4bf', '#fb923c', '#e879f9'];
  const SUBJECT_COLOR_FALLBACK = '#7c8cff';

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const nowIso = () => new Date().toISOString();

  function cleanText(value, max = 1000) {
    if (value === undefined || value === null) return '';
    return String(value).replace(/\u0000/g, '').slice(0, max);
  }

  function cleanName(value, max = 60) {
    return cleanText(value, max).replace(/\s+/g, ' ').trim();
  }

  function cleanColor(value, fallback = SUBJECT_COLOR_FALLBACK) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
  }

  function cleanId(value, prefix) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(value) ? value : S.uid(prefix);
  }

  function uniqueId(value, prefix, seen) {
    let id = cleanId(value, prefix);
    while (seen.has(id)) id = S.uid(prefix);
    seen.add(id);
    return id;
  }

  function toIso(value) {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  function requireNowIso(value) {
    const iso = toIso(value);
    return iso || nowIso();
  }

  function parseDue(value) {
    if (value === null || value === undefined || value === '') return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error('Некорректная дата дедлайна.');
    return date.toISOString();
  }

  function dateKey(value) {
    const date = S.date.fromKey(value);
    return date ? S.date.key(date) : null;
  }

  function nonNegativeNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : fallback;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  // ---- Интервальное повторение (упрощённый SM-2) ----

  function normalizeSrs(raw, now = Date.now()) {
    const source = isObject(raw) ? raw : {};
    const due = Number(source.due);
    const lastReviewedAt = source.lastReviewedAt === null || source.lastReviewedAt === undefined || source.lastReviewedAt === ''
      ? null
      : Number(source.lastReviewedAt);
    return {
      ease: round2(clamp(nonNegativeNumber(source.ease, 2.5), 1.3, 3.2)),
      interval: Math.round(clamp(nonNegativeNumber(source.interval, 0), 0, MAX_INTERVAL)),
      due: Number.isFinite(due) ? due : now,
      reps: Math.round(nonNegativeNumber(source.reps, 0)),
      lapses: Math.round(nonNegativeNumber(source.lapses, 0)),
      lastRating: RATINGS.includes(source.lastRating) ? source.lastRating : null,
      lastReviewedAt: Number.isFinite(lastReviewedAt) ? lastReviewedAt : null
    };
  }

  function initialSrs(now = Date.now()) {
    return { ease: 2.5, interval: 0, due: now, reps: 0, lapses: 0, lastRating: null, lastReviewedAt: null };
  }

  function nextSrs(current, rating, now = Date.now()) {
    if (!RATINGS.includes(rating)) throw new Error('Неизвестная оценка карточки.');
    const previous = normalizeSrs(current, now);
    let { ease, interval, reps, lapses } = previous;
    let due;

    if (rating === 'again') {
      ease = Math.max(1.3, ease - 0.2);
      interval = 0;
      lapses += 1;
      due = now + 10 * MINUTE_MS;
    } else if (rating === 'hard') {
      ease = Math.max(1.3, ease - 0.15);
      interval = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2));
      due = now + interval * DAY_MS;
    } else if (rating === 'good') {
      if (reps === 0 || interval === 0) interval = 1;
      else if (interval <= 1) interval = 3;
      else interval = Math.round(interval * ease);
      due = now + interval * DAY_MS;
    } else {
      ease = Math.min(3.2, ease + 0.15);
      if (reps === 0 || interval === 0) interval = 3;
      else interval = Math.round(Math.max(interval, 1) * ease * 1.3);
      due = now + interval * DAY_MS;
    }

    interval = clamp(interval, 0, MAX_INTERVAL);
    reps += 1;

    return {
      ease: round2(ease),
      interval,
      due: rating === 'again' ? due : now + interval * DAY_MS,
      reps,
      lapses,
      lastRating: rating,
      lastReviewedAt: now
    };
  }

  function cardProgress(cards, now = Date.now()) {
    const list = Array.isArray(cards) ? cards : [];
    let due = 0;
    let studied = 0;
    let mastered = 0;
    let fresh = 0;
    list.forEach(card => {
      const srs = normalizeSrs(card && card.srs, now);
      if (srs.reps === 0) fresh += 1;
      else studied += 1;
      if (srs.interval >= 21) mastered += 1;
      if (srs.due <= now) due += 1;
    });
    const total = list.length;
    return {
      total,
      due,
      fresh,
      studied,
      mastered,
      studiedPct: total ? Math.round((studied / total) * 100) : 0,
      masteredPct: total ? Math.round((mastered / total) * 100) : 0
    };
  }

  const srs = {
    RATINGS,
    initial: initialSrs,
    normalize: normalizeSrs,
    next: nextSrs,
    progress: cardProgress,
    preview(card, rating, now = Date.now()) {
      const next = nextSrs(card && card.srs, rating, now);
      return { interval: next.interval, due: next.due, rating };
    }
  };

  // ---- Нормализация и восстановление данных ----

  function normalizeSubjects(raw) {
    if (!Array.isArray(raw)) return DEFAULT_SUBJECTS.map(subject => ({ ...subject }));
    const result = [];
    const ids = new Set();
    const names = new Set();
    raw.forEach(item => {
      if (!isObject(item)) return;
      const name = cleanName(item.name, 60);
      const key = name.toLocaleLowerCase('ru');
      if (!name || names.has(key)) return;
      names.add(key);
      result.push({ id: uniqueId(item.id, 'subject', ids), name, color: cleanColor(item.color, SUBJECT_COLORS[result.length % SUBJECT_COLORS.length]) });
    });
    return result;
  }

  function normalizeTasks(raw, subjectIds, nowIsoValue) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const ids = new Set();
    raw.forEach(item => {
      if (!isObject(item)) return;
      const title = cleanText(item.title, 160).trim();
      if (!title) return;
      const status = TASK_STATUSES.includes(item.status) ? item.status : 'todo';
      const priority = TASK_PRIORITIES.includes(item.priority) ? item.priority : 'medium';
      const subjectId = subjectIds.has(item.subjectId) ? item.subjectId : '';
      const createdAt = requireNowIso(item.createdAt);
      const updatedAt = requireNowIso(item.updatedAt || createdAt);
      const completedAt = status === 'done' ? (toIso(item.completedAt) || updatedAt) : null;
      result.push({
        id: uniqueId(item.id, 'task', ids),
        title,
        description: cleanText(item.description, 3000),
        subjectId,
        due: toIso(item.due),
        priority,
        status,
        createdAt,
        updatedAt,
        completedAt
      });
    });
    return result;
  }

  function normalizeNotes(raw, subjectIds, nowIsoValue) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const ids = new Set();
    raw.forEach(item => {
      if (!isObject(item)) return;
      const subjectId = subjectIds.has(item.subjectId) ? item.subjectId : '';
      result.push({
        id: uniqueId(item.id, 'note', ids),
        title: cleanText(item.title, 200).trim(),
        content: cleanText(item.content, 250000),
        subjectId,
        category: cleanName(item.category, 60),
        createdAt: requireNowIso(item.createdAt),
        updatedAt: requireNowIso(item.updatedAt || item.createdAt)
      });
    });
    return result;
  }

  function normalizeCategories(raw, notes) {
    const source = Array.isArray(raw) ? raw : DEFAULT_CATEGORIES.slice();
    const result = [];
    const seen = new Set();
    const add = value => {
      const name = cleanName(value, 60);
      const key = name.toLocaleLowerCase('ru');
      if (!name || seen.has(key)) return;
      seen.add(key);
      result.push(name);
    };
    source.forEach(add);
    (notes || []).forEach(note => add(note.category));
    return result;
  }

  function normalizeCards(raw, now = Date.now()) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const ids = new Set();
    raw.forEach(item => {
      if (!isObject(item)) return;
      const front = cleanText(item.front, 1000).trim();
      const back = cleanText(item.back, 5000).trim();
      if (!front || !back) return;
      result.push({
        id: uniqueId(item.id, 'card', ids),
        front,
        back,
        srs: normalizeSrs(item.srs, now)
      });
    });
    return result;
  }

  function normalizeDecks(raw, subjectIds, now = Date.now()) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const ids = new Set();
    raw.forEach(item => {
      if (!isObject(item)) return;
      const title = cleanText(item.title, 120).trim();
      if (!title) return;
      const createdAt = requireNowIso(item.createdAt);
      result.push({
        id: uniqueId(item.id, 'deck', ids),
        title,
        description: cleanText(item.description, 600),
        subjectId: subjectIds.has(item.subjectId) ? item.subjectId : '',
        cards: normalizeCards(item.cards, now),
        createdAt,
        updatedAt: requireNowIso(item.updatedAt || createdAt)
      });
    });
    return result;
  }

  function normalizeTopics(raw) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const ids = new Set();
    raw.forEach(item => {
      const title = typeof item === 'string' ? cleanText(item, 160).trim() : cleanText(isObject(item) ? item.title : '', 160).trim();
      if (!title) return;
      result.push({
        id: uniqueId(isObject(item) ? item.id : '', 'topic', ids),
        title,
        done: Boolean(isObject(item) && item.done)
      });
    });
    return result;
  }

  function normalizeExams(raw, subjectIds) {
    if (!Array.isArray(raw)) return [];
    const result = [];
    const ids = new Set();
    raw.forEach(item => {
      if (!isObject(item)) return;
      const title = cleanText(item.title, 160).trim();
      const date = dateKey(item.date);
      if (!title || !date) return;
      const createdAt = requireNowIso(item.createdAt);
      result.push({
        id: uniqueId(item.id, 'exam', ids),
        title,
        subjectId: subjectIds.has(item.subjectId) ? item.subjectId : '',
        date,
        topics: normalizeTopics(item.topics),
        createdAt,
        updatedAt: requireNowIso(item.updatedAt || createdAt)
      });
    });
    return result;
  }

  function normalizeActivity(raw) {
    const result = {};
    if (!isObject(raw)) return result;
    Object.keys(raw).filter(key => S.date.fromKey(key)).sort().slice(-1000).forEach(key => {
      const entry = raw[key];
      if (!isObject(entry)) return;
      const clean = {
        pomodoros: Math.round(nonNegativeNumber(entry.pomodoros, 0)),
        focusMinutes: Math.round(nonNegativeNumber(entry.focusMinutes, 0)),
        cardsReviewed: Math.round(nonNegativeNumber(entry.cardsReviewed, 0))
      };
      if (clean.pomodoros || clean.focusMinutes || clean.cardsReviewed) result[key] = clean;
    });
    return result;
  }

  function normalize(raw) {
    const source = isObject(raw) ? raw : {};
    const now = Date.now();
    const subjects = normalizeSubjects(source.subjects);
    const subjectIds = new Set(subjects.map(subject => subject.id));
    const tasks = normalizeTasks(source.tasks, subjectIds, now);
    const notes = normalizeNotes(source.notes, subjectIds, now);
    return {
      schema: SCHEMA,
      subjects,
      noteCategories: normalizeCategories(source.noteCategories, notes),
      tasks,
      notes,
      decks: normalizeDecks(source.decks, subjectIds, now),
      exams: normalizeExams(source.exams, subjectIds),
      activity: normalizeActivity(source.activity),
      profile: { name: cleanName(isObject(source.profile) ? source.profile.name : '', 40) }
    };
  }

  let corruptRecovered = false;
  function loadData() {
    const raw = S.storage.getRaw(KEY);
    if (raw === null) return normalize({});
    try {
      const parsed = JSON.parse(raw);
      if (!isObject(parsed)) throw new Error('Повреждённая структура данных');
      return normalize(parsed);
    } catch (error) {
      if (S.storage.getRaw(KEY + '-corrupt') === null) S.storage.setRaw(KEY + '-corrupt', raw);
      corruptRecovered = true;
      return normalize({});
    }
  }

  let data = loadData();
  let lastSaveOk = true;

  function persist(reason) {
    lastSaveOk = S.storage.set(KEY, data);
    S.emit('study:changed', { reason, ok: lastSaveOk });
    return data;
  }

  function normalizeNameInput(value, label, max = 60) {
    const name = cleanName(value, max);
    if (!name) throw new Error(`Введите ${label}.`);
    return name;
  }

  function ensureSubject(id) {
    if (!id) return '';
    if (!data.subjects.some(subject => subject.id === id)) throw new Error('Предмет не найден.');
    return id;
  }

  function ensureCategoryName(value, { add = false } = {}) {
    const name = cleanName(value, 60);
    if (!name) return '';
    const existing = data.noteCategories.find(category => category.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'));
    if (existing) return existing;
    if (add) {
      data.noteCategories.push(name);
      return name;
    }
    return name;
  }

  // ---- Задания ----

  function findTask(id) {
    const task = data.tasks.find(item => item.id === id);
    if (!task) throw new Error('Задание не найдено.');
    return task;
  }

  function validatePriority(priority) {
    if (!TASK_PRIORITIES.includes(priority)) throw new Error('Некорректный приоритет задания.');
    return priority;
  }

  function validateStatus(status) {
    if (!TASK_STATUSES.includes(status)) throw new Error('Некорректный статус задания.');
    return status;
  }

  function createTask(input = {}) {
    const title = cleanText(input.title, 160).trim();
    if (!title) throw new Error('Введите название задания.');
    const status = validateStatus(input.status || 'todo');
    const now = nowIso();
    const task = {
      id: S.uid('task'),
      title,
      description: cleanText(input.description, 3000),
      subjectId: ensureSubject(input.subjectId || ''),
      due: parseDue(input.due),
      priority: validatePriority(input.priority || 'medium'),
      status,
      createdAt: now,
      updatedAt: now,
      completedAt: status === 'done' ? now : null
    };
    data.tasks.unshift(task);
    persist('task:create');
    return task;
  }

  function updateTask(id, patch = {}, reason = 'task:update') {
    const task = findTask(id);
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
      const title = cleanText(patch.title, 160).trim();
      if (!title) throw new Error('Введите название задания.');
      task.title = title;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'description')) task.description = cleanText(patch.description, 3000);
    if (Object.prototype.hasOwnProperty.call(patch, 'subjectId')) task.subjectId = ensureSubject(patch.subjectId || '');
    if (Object.prototype.hasOwnProperty.call(patch, 'due')) task.due = parseDue(patch.due);
    if (Object.prototype.hasOwnProperty.call(patch, 'priority')) task.priority = validatePriority(patch.priority);
    if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
      const nextStatus = validateStatus(patch.status);
      if (nextStatus === 'done' && task.status !== 'done') task.completedAt = nowIso();
      if (nextStatus !== 'done') task.completedAt = null;
      task.status = nextStatus;
    }
    task.updatedAt = nowIso();
    persist(reason);
    return task;
  }

  function setTaskStatus(id, status) {
    const task = findTask(id);
    const nextStatus = validateStatus(status);
    if (task.status === nextStatus) return task;
    return updateTask(id, { status: nextStatus }, 'task:status');
  }

  function deleteTask(id) {
    const index = data.tasks.findIndex(item => item.id === id);
    if (index === -1) throw new Error('Задание не найдено.');
    const [removed] = data.tasks.splice(index, 1);
    persist('task:delete');
    return removed;
  }

  // ---- Заметки ----

  function findNote(id) {
    const note = data.notes.find(item => item.id === id);
    if (!note) throw new Error('Заметка не найдена.');
    return note;
  }

  function createNote(input = {}) {
    const now = nowIso();
    const note = {
      id: S.uid('note'),
      title: cleanText(input.title, 200).trim(),
      content: cleanText(input.content, 250000),
      subjectId: ensureSubject(input.subjectId || ''),
      category: ensureCategoryName(input.category || '', { add: true }),
      createdAt: now,
      updatedAt: now
    };
    data.notes.unshift(note);
    persist('note:create');
    return note;
  }

  function updateNote(id, patch = {}, reason = 'note:update') {
    const note = findNote(id);
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) note.title = cleanText(patch.title, 200).trim();
    if (Object.prototype.hasOwnProperty.call(patch, 'content')) note.content = cleanText(patch.content, 250000);
    if (Object.prototype.hasOwnProperty.call(patch, 'subjectId')) note.subjectId = ensureSubject(patch.subjectId || '');
    if (Object.prototype.hasOwnProperty.call(patch, 'category')) note.category = ensureCategoryName(patch.category || '', { add: true });
    note.updatedAt = nowIso();
    persist(reason);
    return note;
  }

  function deleteNote(id) {
    const index = data.notes.findIndex(item => item.id === id);
    if (index === -1) throw new Error('Заметка не найдена.');
    const [removed] = data.notes.splice(index, 1);
    persist('note:delete');
    return removed;
  }

  // ---- Наборы карточек ----

  function findDeck(id) {
    const deck = data.decks.find(item => item.id === id);
    if (!deck) throw new Error('Набор карточек не найден.');
    return deck;
  }

  function prepareCards(rawCards, existingCards = [], now = Date.now()) {
    if (!Array.isArray(rawCards)) throw new Error('Добавьте хотя бы одну карточку.');
    const existingById = new Map((existingCards || []).map(card => [card.id, card]));
    const seen = new Set();
    const result = [];
    let hasPartialCard = false;
    let hasTooMany = false;

    rawCards.forEach(item => {
      if (!isObject(item)) return;
      const front = cleanText(item.front, 1000).trim();
      const back = cleanText(item.back, 5000).trim();
      if (!front && !back) return;
      if (!front || !back) { hasPartialCard = true; return; }
      let id = cleanId(item.id, 'card');
      if (existingById.has(id) && !seen.has(id)) {
        seen.add(id);
      } else {
        id = cleanId('', 'card');
        while (seen.has(id)) id = S.uid('card');
        seen.add(id);
      }
      if (result.length >= 500) { hasTooMany = true; return; }
      const existing = existingById.get(id);
      result.push({ id, front, back, srs: existing ? normalizeSrs(existing.srs, now) : initialSrs(now) });
    });

    if (hasPartialCard) throw new Error('Заполните и вопрос, и ответ у всех карточек.');
    if (hasTooMany) throw new Error('В одном наборе может быть не больше 500 карточек.');
    if (!result.length) throw new Error('Добавьте хотя бы одну карточку с вопросом и ответом.');
    return result;
  }

  function createDeck(input = {}) {
    const title = cleanText(input.title, 120).trim();
    if (!title) throw new Error('Введите название набора.');
    const now = Date.now();
    const deck = {
      id: S.uid('deck'),
      title,
      description: cleanText(input.description, 600),
      subjectId: ensureSubject(input.subjectId || ''),
      cards: prepareCards(input.cards, [], now),
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    data.decks.unshift(deck);
    persist('deck:create');
    return deck;
  }

  function updateDeck(id, patch = {}, reason = 'deck:update') {
    const deck = findDeck(id);
    let cards = null;
    if (Object.prototype.hasOwnProperty.call(patch, 'cards')) cards = prepareCards(patch.cards, deck.cards, Date.now());
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
      const title = cleanText(patch.title, 120).trim();
      if (!title) throw new Error('Введите название набора.');
      deck.title = title;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'description')) deck.description = cleanText(patch.description, 600);
    if (Object.prototype.hasOwnProperty.call(patch, 'subjectId')) deck.subjectId = ensureSubject(patch.subjectId || '');
    if (cards) deck.cards = cards;
    deck.updatedAt = nowIso();
    persist(reason);
    return deck;
  }

  function deleteDeck(id) {
    const index = data.decks.findIndex(item => item.id === id);
    if (index === -1) throw new Error('Набор карточек не найден.');
    const [removed] = data.decks.splice(index, 1);
    persist('deck:delete');
    return removed;
  }

  function reviewCard(deckId, cardId, rating, now = Date.now()) {
    const deck = findDeck(deckId);
    const card = deck.cards.find(item => item.id === cardId);
    if (!card) throw new Error('Карточка не найдена.');
    card.srs = nextSrs(card.srs, rating, now);
    const entry = ensureActivity(S.date.key(now));
    entry.cardsReviewed += 1;
    persist('card:review');
    return card;
  }

  // ---- Экзамены ----

  function findExam(id) {
    const exam = data.exams.find(item => item.id === id);
    if (!exam) throw new Error('Экзамен не найден.');
    return exam;
  }

  function validExamDate(value) {
    const key = dateKey(value);
    if (!key) throw new Error('Укажите корректную дату экзамена.');
    return key;
  }

  function createExam(input = {}) {
    const title = cleanText(input.title, 160).trim();
    if (!title) throw new Error('Введите название экзамена.');
    const now = nowIso();
    const exam = {
      id: S.uid('exam'),
      title,
      subjectId: ensureSubject(input.subjectId || ''),
      date: validExamDate(input.date),
      topics: normalizeTopics(input.topics),
      createdAt: now,
      updatedAt: now
    };
    data.exams.unshift(exam);
    persist('exam:create');
    return exam;
  }

  function updateExam(id, patch = {}) {
    const exam = findExam(id);
    let topics = null;
    if (Object.prototype.hasOwnProperty.call(patch, 'topics')) {
      topics = normalizeTopics(patch.topics);
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
      const title = cleanText(patch.title, 160).trim();
      if (!title) throw new Error('Введите название экзамена.');
      exam.title = title;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'subjectId')) exam.subjectId = ensureSubject(patch.subjectId || '');
    if (Object.prototype.hasOwnProperty.call(patch, 'date')) exam.date = validExamDate(patch.date);
    if (topics) exam.topics = topics;
    exam.updatedAt = nowIso();
    persist('exam:update');
    return exam;
  }

  function addExamTopic(examId, title) {
    const exam = findExam(examId);
    const clean = cleanText(title, 160).trim();
    if (!clean) throw new Error('Введите тему.');
    exam.topics.push({ id: S.uid('topic'), title: clean, done: false });
    exam.updatedAt = nowIso();
    persist('exam:update');
    return exam;
  }

  function toggleExamTopic(examId, topicId, done) {
    const exam = findExam(examId);
    const topic = exam.topics.find(item => item.id === topicId);
    if (!topic) throw new Error('Тема не найдена.');
    topic.done = typeof done === 'boolean' ? done : !topic.done;
    exam.updatedAt = nowIso();
    persist('exam:update');
    return exam;
  }

  function deleteExamTopic(examId, topicId) {
    const exam = findExam(examId);
    const index = exam.topics.findIndex(item => item.id === topicId);
    if (index === -1) throw new Error('Тема не найдена.');
    exam.topics.splice(index, 1);
    exam.updatedAt = nowIso();
    persist('exam:update');
    return exam;
  }

  function deleteExam(id) {
    const index = data.exams.findIndex(item => item.id === id);
    if (index === -1) throw new Error('Экзамен не найден.');
    const [removed] = data.exams.splice(index, 1);
    persist('exam:delete');
    return removed;
  }

  // ---- Предметы, категории, профиль ----

  function subjectUsage(id) {
    const count = list => list.filter(item => item.subjectId === id).length;
    const usage = { tasks: count(data.tasks), notes: count(data.notes), decks: count(data.decks), exams: count(data.exams) };
    usage.total = usage.tasks + usage.notes + usage.decks + usage.exams;
    return usage;
  }

  function subjectNameExists(name, exceptId) {
    const key = name.toLocaleLowerCase('ru');
    return data.subjects.some(subject => subject.id !== exceptId && subject.name.toLocaleLowerCase('ru') === key);
  }

  function createSubject(input = {}) {
    const name = normalizeNameInput(input.name, 'название предмета');
    if (subjectNameExists(name)) throw new Error('Такой предмет уже есть.');
    const subject = {
      id: S.uid('subject'),
      name,
      color: cleanColor(input.color, SUBJECT_COLORS[data.subjects.length % SUBJECT_COLORS.length])
    };
    data.subjects.push(subject);
    persist('subject:create');
    return subject;
  }

  function updateSubject(id, patch = {}) {
    const subject = data.subjects.find(item => item.id === id);
    if (!subject) throw new Error('Предмет не найден.');
    if (Object.prototype.hasOwnProperty.call(patch, 'name')) {
      const name = normalizeNameInput(patch.name, 'название предмета');
      if (subjectNameExists(name, id)) throw new Error('Такой предмет уже есть.');
      subject.name = name;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'color')) subject.color = cleanColor(patch.color, subject.color);
    persist('subject:update');
    return subject;
  }

  function deleteSubject(id) {
    const index = data.subjects.findIndex(item => item.id === id);
    if (index === -1) throw new Error('Предмет не найден.');
    const usage = subjectUsage(id);
    data.subjects.splice(index, 1);
    [data.tasks, data.notes, data.decks, data.exams].forEach(list => {
      list.forEach(item => { if (item.subjectId === id) item.subjectId = ''; });
    });
    persist('subject:delete');
    return usage;
  }

  function categoryUsage(name) {
    return data.notes.filter(note => note.category === name).length;
  }

  function categoryExists(name, exceptName) {
    const key = name.toLocaleLowerCase('ru');
    return data.noteCategories.some(category => category !== exceptName && category.toLocaleLowerCase('ru') === key);
  }

  function addCategory(input = {}) {
    const name = normalizeNameInput(typeof input === 'string' ? input : input.name, 'название категории');
    if (categoryExists(name)) throw new Error('Такая категория уже есть.');
    data.noteCategories.push(name);
    persist('category:create');
    return name;
  }

  function renameCategory(oldName, newNameInput) {
    const index = data.noteCategories.findIndex(category => category === oldName);
    if (index === -1) throw new Error('Категория не найдена.');
    const newName = normalizeNameInput(newNameInput, 'название категории');
    if (categoryExists(newName, oldName)) throw new Error('Такая категория уже есть.');
    data.noteCategories[index] = newName;
    data.notes.forEach(note => { if (note.category === oldName) note.category = newName; });
    persist('category:update');
    return newName;
  }

  function deleteCategory(name) {
    const index = data.noteCategories.findIndex(category => category === name);
    if (index === -1) throw new Error('Категория не найдена.');
    const usage = categoryUsage(name);
    data.noteCategories.splice(index, 1);
    data.notes.forEach(note => { if (note.category === name) note.category = ''; });
    persist('category:delete');
    return usage;
  }

  function setProfileName(value) {
    data.profile.name = cleanName(value, 40);
    persist('profile:update');
    return data.profile;
  }

  // ---- Активность и статистика ----

  function ensureActivity(key) {
    if (!isObject(data.activity[key])) data.activity[key] = { pomodoros: 0, focusMinutes: 0, cardsReviewed: 0 };
    return data.activity[key];
  }

  const ACTIVITY_FIELDS = ['pomodoros', 'focusMinutes', 'cardsReviewed'];
  function logActivity(field, amount = 1) {
    if (!ACTIVITY_FIELDS.includes(field)) throw new Error('Неизвестный показатель активности.');
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return null;
    const entry = ensureActivity(S.date.key());
    entry[field] = Math.round(nonNegativeNumber(entry[field], 0) + value);
    persist('activity');
    return entry;
  }

  function logPomodoro(minutes) {
    const value = Math.round(Number(minutes));
    if (!Number.isFinite(value) || value <= 0) throw new Error('Некорректная длительность сессии.');
    const entry = ensureActivity(S.date.key());
    entry.pomodoros += 1;
    entry.focusMinutes += value;
    persist('activity');
    return entry;
  }

  function getActivity(key) {
    const entry = data.activity[key];
    return {
      pomodoros: entry ? entry.pomodoros : 0,
      focusMinutes: entry ? entry.focusMinutes : 0,
      cardsReviewed: entry ? entry.cardsReviewed : 0
    };
  }

  function statsForDay(value = new Date()) {
    const key = typeof value === 'string' ? value : S.date.key(value);
    const dayStart = S.date.fromKey(key) || S.date.startOfDay(new Date());
    const nextDay = S.date.addDays(dayStart, 1);
    const startMs = dayStart.getTime();
    const endMs = nextDay.getTime();
    const activity = getActivity(key);
    const tasksDone = data.tasks.filter(task => {
      if (!task.completedAt) return false;
      const ms = new Date(task.completedAt).getTime();
      return ms >= startMs && ms < endMs;
    }).length;
    const notesEdited = data.notes.filter(note => {
      if (!note.title && !note.content) return false;
      const ms = new Date(note.updatedAt).getTime();
      return ms >= startMs && ms < endMs;
    }).length;
    const score = tasksDone * 3 + activity.cardsReviewed + Math.round(activity.focusMinutes / 5) + (notesEdited > 0 ? 2 : 0);
    return {
      key,
      tasksDone,
      notesEdited,
      pomodoros: activity.pomodoros,
      focusMinutes: activity.focusMinutes,
      cardsReviewed: activity.cardsReviewed,
      active: score > 0,
      score
    };
  }

  function weekStats(days = 7, endDate = new Date()) {
    const result = [];
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const date = S.date.addDays(S.date.startOfDay(endDate), -offset);
      const stats = statsForDay(date);
      result.push({ ...stats, date });
    }
    return result;
  }

  function currentStreak(now = new Date()) {
    let cursor = S.date.startOfDay(now);
    let streak = 0;
    if (!statsForDay(cursor).active) cursor = S.date.addDays(cursor, -1);
    while (statsForDay(cursor).active) {
      streak += 1;
      cursor = S.date.addDays(cursor, -1);
      if (streak > 3650) break;
    }
    return streak;
  }

  const api = {
    schema: SCHEMA,
    subjectColors: SUBJECT_COLORS,
    statuses: TASK_STATUSES,
    priorities: TASK_PRIORITIES,
    get data() { return data; },
    get lastSaveOk() { return lastSaveOk; },
    get corruptRecovered() { return corruptRecovered; },
    normalize,
    srs,
    // Задания
    createTask,
    updateTask,
    setTaskStatus,
    deleteTask,
    // Заметки
    createNote,
    updateNote,
    deleteNote,
    // Карточки
    createDeck,
    updateDeck,
    deleteDeck,
    reviewCard,
    // Экзамены
    createExam,
    updateExam,
    addExamTopic,
    toggleExamTopic,
    deleteExamTopic,
    deleteExam,
    // Предметы и категории
    subjectUsage,
    createSubject,
    updateSubject,
    deleteSubject,
    categoryUsage,
    addCategory,
    renameCategory,
    deleteCategory,
    setProfileName,
    // Активность
    logActivity,
    logPomodoro,
    getActivity,
    statsForDay,
    weekStats,
    currentStreak
  };

  S.srs = srs;
  S.store = api;
})(window.STB);
