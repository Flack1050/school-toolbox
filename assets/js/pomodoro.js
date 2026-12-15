/* Pomodoro: остаток считается по метке времени endAt, а не вычитанием секунды на каждом тике */
(function (S) {
  const { $ } = S, st = S.storage;
  const NAMES = { work: 'Работа', short: 'Короткий перерыв', long: 'Длинный перерыв' };
  const LIMITS = { work: [1, 180], short: [1, 60], long: [1, 90] };
  const CIRC = 2 * Math.PI * 90;
  let cfg, stats, mode = 'work', remaining, endAt = null, timer = null, audioCtx;

  const total = () => cfg[mode] * 60000;
  const fmt = ms => { const s = Math.ceil(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  // AudioContext можно запустить только после действия пользователя, поэтому создаём его при нажатии «Старт»
  function audio() {
    try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { /* нет звука */ }
    return audioCtx;
  }
  S.unlockAudio = audio;
  S.beep = function () {
    const a = audio();
    if (!a || !st.get('sound', true)) return;
    [784, 784, 1047].forEach((freq, i) => {
      const osc = a.createOscillator(), gain = a.createGain(), t = a.currentTime + i * 0.3;
      osc.frequency.value = freq; osc.connect(gain); gain.connect(a.destination);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.3, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.start(t); osc.stop(t + 0.3);
    });
  };

  function render() {
    $('#pomoTime').textContent = fmt(remaining);
    $('#pomoLabel').textContent = NAMES[mode];
    $('#pomoRing').style.strokeDashoffset = CIRC * remaining / total();
    $('#pomoCount').textContent = stats.n;
    $('#pomoStart').textContent = timer ? 'Пауза' : remaining < total() ? 'Продолжить' : 'Старт';
    document.querySelectorAll('#pomoTabs button').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  }
  function stop() { clearInterval(timer); timer = null; endAt = null; }
  function setMode(m) { stop(); mode = m; remaining = total(); render(); }
  function update() { remaining = Math.max(0, endAt - Date.now()); render(); if (!remaining) finish(); }
  function finish() {
    stop(); S.beep();
    if (mode === 'work') { stats.n++; st.set('pomo-stats', stats); }
    const next = mode !== 'work' ? 'work' : stats.n % 4 === 0 ? 'long' : 'short';
    setMode(next);
    $('#pomoMsg').textContent = 'Время вышло! Следующий режим: ' + NAMES[next] + '.';
  }
  function toggle() {
    $('#pomoMsg').textContent = '';
    if (timer) { update(); stop(); render(); return; } // пауза
    audio(); endAt = Date.now() + remaining; timer = setInterval(update, 250); render();
  }

  function bindSettings() {
    [['work', '#cfgWork'], ['short', '#cfgShort'], ['long', '#cfgLong']].forEach(([key, sel]) => {
      const input = $(sel); input.value = cfg[key];
      input.addEventListener('change', () => {
        const [lo, hi] = LIMITS[key], v = Math.round(+input.value);
        if (!(v >= lo && v <= hi)) { input.value = cfg[key]; $('#pomoMsg').textContent = 'Допустимо от ' + lo + ' до ' + hi + ' минут.'; return; }
        cfg[key] = v; st.set('pomo-cfg', cfg); $('#pomoMsg').textContent = '';
        if (key === mode && !timer) remaining = total();
        render();
      });
    });
  }

  S.modules.push(() => {
    cfg = Object.assign({ work: 25, short: 5, long: 15 }, st.get('pomo-cfg', {}));
    const today = new Date().toDateString(), saved = st.get('pomo-stats', null);
    stats = saved && saved.d === today ? saved : { d: today, n: 0 };
    remaining = total();
    $('#pomoRing').style.strokeDasharray = CIRC;
    document.querySelectorAll('#pomoTabs button').forEach(b => b.addEventListener('click', () => { $('#pomoMsg').textContent = ''; setMode(b.dataset.mode); }));
    $('#pomoStart').addEventListener('click', toggle);
    $('#pomoReset').addEventListener('click', () => { stop(); remaining = total(); $('#pomoMsg').textContent = ''; render(); });
    document.addEventListener('visibilitychange', () => { if (timer) update(); }); // пересчёт после возврата на вкладку
    bindSettings(); render();
  });
})(window.STB);
