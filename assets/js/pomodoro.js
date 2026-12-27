/* Pomodoro: остаток считается по метке времени endAt, а не вычитанием секунды на каждом тике */
(function (S) {
  'use strict';

  const { $ } = S;
  const st = S.storage;
  const NAMES = { work: 'Работа', short: 'Короткий перерыв', long: 'Длинный перерыв' };
  const DEFAULTS = { work: 25, short: 5, long: 15 };
  const LIMITS = { work: [1, 180], short: [1, 60], long: [1, 90] };
  const CIRC = 2 * Math.PI * 90;
  let cfg, stats, mode = 'work', remaining, endAt = null, timer = null, audioCtx;

  const total = () => cfg[mode] * 60000;
  const fmt = ms => {
    const seconds = Math.ceil(ms / 1000);
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  };

  function ensureStatsDay() {
    const today = new Date().toDateString();
    if (!stats || stats.d !== today) stats = { d: today, n: 0 };
  }

  function getState() {
    ensureStatsDay();
    return {
      mode,
      remaining: timer && endAt ? Math.max(0, endAt - Date.now()) : remaining,
      total: total(),
      running: Boolean(timer),
      todayCount: stats.n,
      config: { ...cfg }
    };
  }

  function emitState() {
    S.emit('pomodoro:change', getState());
  }

  function setMessage(text, ok = false) {
    const element = $('#pomoMsg');
    if (!element) return;
    element.textContent = text;
    element.className = 'msg center' + (ok ? ' ok' : '');
  }

  // AudioContext можно запустить только после действия пользователя, поэтому создаём его при нажатии «Старт»
  function audio() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch (error) { /* нет звука */ }
    return audioCtx;
  }
  S.unlockAudio = audio;
  S.beep = function () {
    const context = audio();
    if (!context || !st.get('sound', true)) return;
    [784, 784, 1047].forEach((freq, index) => {
      const osc = context.createOscillator();
      const gain = context.createGain();
      const time = context.currentTime + index * 0.3;
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(context.destination);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.3, time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.25);
      osc.start(time);
      osc.stop(time + 0.3);
    });
  };

  function render() {
    ensureStatsDay();
    const timeElement = $('#pomoTime');
    const labelElement = $('#pomoLabel');
    const ring = $('#pomoRing');
    const start = $('#pomoStart');
    const count = $('#pomoCount');
    if (!timeElement || !labelElement || !ring || !start || !count) return;
    timeElement.textContent = fmt(remaining);
    labelElement.textContent = NAMES[mode];
    ring.style.strokeDashoffset = String(CIRC * Math.max(0, Math.min(1, remaining / total())));
    count.textContent = String(stats.n);
    const label = timer ? 'Пауза' : remaining < total() ? 'Продолжить' : 'Старт';
    start.innerHTML = `${S.icon(timer ? 'pause' : 'play')}<span>${label}</span>`;
    S.$$('#pomoTabs button').forEach(button => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    emitState();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    endAt = null;
  }

  function setMode(nextMode) {
    stop();
    mode = nextMode;
    remaining = total();
    render();
  }

  function finish() {
    stop();
    S.beep();
    const finishedMode = mode;
    if (finishedMode === 'work') {
      ensureStatsDay();
      stats.n += 1;
      st.set('pomo-stats', stats);
      try { S.store.logPomodoro(cfg.work); } catch (error) { /* статистика недоступна */ }
    }
    const next = finishedMode !== 'work' ? 'work' : stats.n % 4 === 0 ? 'long' : 'short';
    setMode(next);
    setMessage('Время вышло! Следующий режим: ' + NAMES[next] + '.', true);
    if (S.currentView !== 'pomodoro') {
      const text = finishedMode === 'work'
        ? `Рабочая сессия завершена. Следующий режим: ${NAMES[next]}.`
        : `Перерыв закончен. Следующий режим: ${NAMES[next]}.`;
      S.ui.toast(text, 'success', 5000);
    }
  }

  function update() {
    if (!endAt) return;
    remaining = Math.max(0, endAt - Date.now());
    render();
    if (!remaining) finish();
  }

  function toggle() {
    if (timer) {
      remaining = Math.max(0, endAt - Date.now());
      stop();
      if (!remaining) { finish(); return; }
      setMessage('', false);
      render();
      return;
    }
    audio();
    endAt = Date.now() + remaining;
    timer = setInterval(update, 250);
    setMessage('', false);
    render();
  }

  function reset() {
    stop();
    remaining = total();
    setMessage('', false);
    render();
  }

  function toggleMode(nextMode) {
    if (!NAMES[nextMode]) return;
    setMessage('', false);
    setMode(nextMode);
  }

  function normalizeConfig(raw) {
    const result = {};
    ['work', 'short', 'long'].forEach(key => {
      const [min, max] = LIMITS[key];
      const value = Math.round(Number(raw && raw[key]));
      result[key] = Number.isFinite(value) && value >= min && value <= max ? value : DEFAULTS[key];
    });
    return result;
  }

  function bindSettings() {
    [['work', '#cfgWork'], ['short', '#cfgShort'], ['long', '#cfgLong']].forEach(([key, selector]) => {
      const input = $(selector);
      if (!input) return;
      input.value = cfg[key];
      input.addEventListener('change', () => {
        const [min, max] = LIMITS[key];
        const value = Math.round(Number(input.value));
        if (!Number.isFinite(value) || value < min || value > max) {
          input.value = cfg[key];
          setMessage('Допустимо от ' + min + ' до ' + max + ' минут.');
          return;
        }
        if (value === cfg[key]) {
          input.value = value;
          return;
        }
        const wasRunning = Boolean(timer) && key === mode;
        cfg[key] = value;
        st.set('pomo-cfg', cfg);
        input.value = value;
        setMessage('', false);
        if (key === mode) {
          stop();
          remaining = total();
          if (wasRunning) S.ui.toast('Длительность изменена — таймер сброшен.', 'info', 2600);
        }
        render();
      });
    });
  }

  S.modules.push(() => {
    if (!$('#pomodoro')) return;
    cfg = normalizeConfig(st.get('pomo-cfg', {}));
    const today = new Date().toDateString();
    const saved = st.get('pomo-stats', null);
    const savedCount = saved && saved.d === today ? Math.max(0, Math.round(Number(saved.n) || 0)) : 0;
    stats = { d: today, n: savedCount };
    remaining = total();
    const ring = $('#pomoRing');
    if (ring) ring.style.strokeDasharray = String(CIRC);
    S.$$('#pomoTabs button').forEach(button => button.addEventListener('click', () => toggleMode(button.dataset.mode)));
    const start = $('#pomoStart');
    if (start) start.addEventListener('click', toggle);
    const resetButton = $('#pomoReset');
    if (resetButton) resetButton.addEventListener('click', reset);
    document.addEventListener('visibilitychange', () => { if (timer) update(); });
    bindSettings();
    render();
  });

  S.pomodoro = {
    getState,
    toggle,
    reset,
    setMode: toggleMode
  };
})(window.STB);
