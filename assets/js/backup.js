/* Резервные копии: экспорт, проверка и транзакционный импорт всех данных приложения */
(function (S) {
  'use strict';

  const APP_ID = 'school-toolbox';
  const FORMAT = 1;
  const KNOWN_KEYS = [
    'stb:study',
    'stb:theme',
    'stb:sound',
    'stb:pomo-cfg',
    'stb:pomo-stats',
    'stb:qr-opts',
    'stb:calc-deg',
    'stb:calc-hist'
  ];
  const THEMES = ['dark', 'light'];
  const QR_SIZES = ['200', '300', '400', '512'];
  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

  function clampInt(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function cleanTheme(value) {
    return THEMES.includes(value) ? value : null;
  }

  function cleanPomoConfig(value) {
    if (!isObject(value)) return null;
    return {
      work: clampInt(value.work, 1, 180, 25),
      short: clampInt(value.short, 1, 60, 5),
      long: clampInt(value.long, 1, 90, 15)
    };
  }

  function cleanPomoStats(value) {
    if (!isObject(value) || typeof value.d !== 'string') return null;
    return { d: value.d.slice(0, 80), n: clampInt(value.n, 0, 10000, 0) };
  }

  function cleanQrOptions(value) {
    if (!isObject(value)) return null;
    const result = {};
    if (QR_SIZES.includes(String(value.size))) result.size = String(value.size);
    if (typeof value.fg === 'string' && COLOR_RE.test(value.fg)) result.fg = value.fg.toLowerCase();
    if (typeof value.bg === 'string' && COLOR_RE.test(value.bg)) result.bg = value.bg.toLowerCase();
    return Object.keys(result).length ? result : null;
  }

  function cleanHistory(value) {
    if (!Array.isArray(value)) return null;
    return value.filter(item => isObject(item) && typeof item.e === 'string' && typeof item.r === 'string')
      .slice(0, 10)
      .map(item => ({ e: item.e.slice(0, 500), r: item.r.slice(0, 500) }));
  }

  function buildBackup() {
    const data = {};
    data['stb:study'] = S.store.data;
    const theme = cleanTheme(S.storage.get('theme', null));
    if (theme) data['stb:theme'] = theme;
    const sound = S.storage.get('sound', null);
    if (typeof sound === 'boolean') data['stb:sound'] = sound;
    const pomoCfg = cleanPomoConfig(S.storage.get('pomo-cfg', null));
    if (pomoCfg) data['stb:pomo-cfg'] = pomoCfg;
    const pomoStats = cleanPomoStats(S.storage.get('pomo-stats', null));
    if (pomoStats) data['stb:pomo-stats'] = pomoStats;
    const qr = cleanQrOptions(S.storage.get('qr-opts', null));
    if (qr) data['stb:qr-opts'] = qr;
    const deg = S.storage.get('calc-deg', null);
    if (typeof deg === 'boolean') data['stb:calc-deg'] = deg;
    const hist = cleanHistory(S.storage.get('calc-hist', null));
    if (hist) data['stb:calc-hist'] = hist;
    return {
      app: APP_ID,
      format: FORMAT,
      exportedAt: new Date().toISOString(),
      data
    };
  }

  function validateBackup(raw) {
    if (!isObject(raw)) return { ok: false, error: 'Файл не содержит JSON-объект резервной копии.' };
    if (raw.app !== APP_ID) return { ok: false, error: 'Это не резервная копия School Toolbox.' };
    if (!Number.isInteger(raw.format)) return { ok: false, error: 'В файле не указана версия формата резервной копии.' };
    if (raw.format > FORMAT) return { ok: false, error: 'Копия создана в более новой версии School Toolbox и пока не поддерживается.' };
    if (raw.format !== FORMAT) return { ok: false, error: 'Формат резервной копии не поддерживается.' };
    if (!isObject(raw.data)) return { ok: false, error: 'В резервной копии отсутствует раздел с данными.' };

    const source = raw.data;
    const study = source['stb:study'];
    if (!isObject(study)) return { ok: false, error: 'В резервной копии нет данных Study Hub.' };
    const arrayFields = ['tasks', 'notes', 'decks', 'exams', 'subjects', 'noteCategories'];
    for (const field of arrayFields) {
      if (field in study && !Array.isArray(study[field])) {
        return { ok: false, error: 'Повреждён раздел Study Hub: поле «' + field + '» должно быть списком.' };
      }
    }

    const clean = { 'stb:study': S.store.normalize(study) };
    const theme = cleanTheme(source['stb:theme']);
    if (theme) clean['stb:theme'] = theme;
    if (typeof source['stb:sound'] === 'boolean') clean['stb:sound'] = source['stb:sound'];
    const pomoCfg = cleanPomoConfig(source['stb:pomo-cfg']);
    if (pomoCfg) clean['stb:pomo-cfg'] = pomoCfg;
    const pomoStats = cleanPomoStats(source['stb:pomo-stats']);
    if (pomoStats) clean['stb:pomo-stats'] = pomoStats;
    const qr = cleanQrOptions(source['stb:qr-opts']);
    if (qr) clean['stb:qr-opts'] = qr;
    if (typeof source['stb:calc-deg'] === 'boolean') clean['stb:calc-deg'] = source['stb:calc-deg'];
    const history = cleanHistory(source['stb:calc-hist']);
    if (history) clean['stb:calc-hist'] = history;

    const normalized = clean['stb:study'];
    const cards = normalized.decks.reduce((sum, deck) => sum + deck.cards.length, 0);
    return {
      ok: true,
      data: clean,
      summary: {
        tasks: normalized.tasks.length,
        notes: normalized.notes.length,
        decks: normalized.decks.length,
        cards,
        exams: normalized.exams.length,
        subjects: normalized.subjects.length,
        exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : null
      }
    };
  }

  function applyBackup(cleanData) {
    if (!isObject(cleanData) || !isObject(cleanData['stb:study'])) throw new Error('Некорректные данные для импорта.');
    let previous = {};
    const storage = window.localStorage;
    try {
      KNOWN_KEYS.concat(S.storage.keys()).forEach(key => {
        if (previous[key] === undefined) {
          const raw = storage.getItem(key);
          if (raw !== null) previous[key] = raw;
        }
      });
    } catch (error) {
      throw new Error('Браузер запретил доступ к локальному хранилищу.');
    }

    try {
      Object.keys(previous).forEach(key => storage.removeItem(key));
      Object.keys(cleanData).forEach(key => {
        if (!KNOWN_KEYS.includes(key)) return;
        storage.setItem(key, JSON.stringify(cleanData[key]));
      });
      const check = storage.getItem('stb:study');
      if (!check) throw new Error('Проверка записи не удалась.');
    } catch (error) {
      try {
        S.storage.keys().forEach(key => storage.removeItem(key));
        Object.keys(previous).forEach(key => storage.setItem(key, previous[key]));
      } catch (rollbackError) {
        throw new Error('Не удалось импортировать данные и восстановить предыдущие. Экспортируйте текущие данные перед повторной попыткой.');
      }
      throw new Error('Не удалось записать резервную копию: возможно, в локальном хранилище не хватает места. Текущие данные сохранены.');
    }
    return true;
  }

  function exportFile() {
    const backup = buildBackup();
    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `school-toolbox-backup-${S.date.key()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return backup;
  }

  S.backup = {
    FORMAT,
    APP_ID,
    KNOWN_KEYS,
    buildBackup,
    validateBackup,
    applyBackup,
    exportFile
  };
})(window.STB);
