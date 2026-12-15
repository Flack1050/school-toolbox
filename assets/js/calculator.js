/* Калькулятор: собственный рекурсивный парсер выражений, eval() не используется */
(function (S) {
  const FN = Object.assign(Object.create(null), { sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, sqrt: Math.sqrt, abs: Math.abs });
  const CONST = Object.assign(Object.create(null), { 'π': Math.PI, pi: Math.PI, e: Math.E });
  const TRIG = ['sin', 'cos', 'tan'];
  const TOKEN = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|([a-zπ√]+)|([-+*\/^%()×÷−]))/y;

  // Разбор строки в токены
  function tokenize(src) {
    const s = src.replace(/,/g, '.'), toks = [];
    let i = 0;
    while (i < s.length) {
      TOKEN.lastIndex = i;
      const m = TOKEN.exec(s);
      if (!m) { if (/^\s*$/.test(s.slice(i))) break; throw new Error('Недопустимый символ'); }
      i = TOKEN.lastIndex;
      if (m[1] !== undefined) toks.push({ t: 'n', v: parseFloat(m[1]) });
      else if (m[2]) toks.push({ t: 'id', v: m[2] });
      else toks.push({ t: 'op', v: { '×': '*', '÷': '/', '−': '-' }[m[3]] || m[3] });
    }
    return toks;
  }

  // Грамматика: expr → term (+|- term)*; term → unary (*|/ unary | неявное умножение)*;
  // unary → -unary | power; power → postfix (^ unary)?; postfix → primary %*
  function evaluate(src, deg) {
    const toks = tokenize(src);
    if (!toks.length) throw new Error('Пустое выражение');
    let p = 0;
    const isOp = v => toks[p] && toks[p].t === 'op' && toks[p].v === v;
    const startsFactor = () => toks[p] && (toks[p].t === 'n' || toks[p].t === 'id' || isOp('('));
    const close = () => { if (!isOp(')')) throw new Error('Не закрыта скобка'); p++; };

    function expr() {
      let v = term();
      while (isOp('+') || isOp('-')) { const o = toks[p++].v, r = term(); v = o === '+' ? v + r : v - r; }
      return v;
    }
    function term() {
      let v = unary();
      for (;;) {
        if (isOp('*') || isOp('/')) {
          const o = toks[p++].v, r = unary();
          if (o === '/' && r === 0) throw new Error('Деление на ноль');
          v = o === '*' ? v * r : v / r;
        } else if (startsFactor()) v *= unary(); // 2(3), 2π, 3sin(x)
        else return v;
      }
    }
    function unary() { if (isOp('-')) { p++; return -unary(); } if (isOp('+')) { p++; return unary(); } return power(); }
    function power() { const b = postfix(); if (isOp('^')) { p++; return Math.pow(b, unary()); } return b; }
    function postfix() { let v = primary(); while (isOp('%')) { p++; v /= 100; } return v; }
    function primary() {
      const k = toks[p++];
      if (!k) throw new Error('Неполное выражение');
      if (k.t === 'n') return k.v;
      if (k.t === 'op' && k.v === '(') { const v = expr(); close(); return v; }
      if (k.t === 'id') {
        if (CONST[k.v] !== undefined) return CONST[k.v];
        const name = k.v === '√' ? 'sqrt' : k.v;
        if (!FN[name]) throw new Error('Неизвестное слово: ' + k.v);
        let arg;
        if (k.v === '√' && !isOp('(')) arg = power(); // √9
        else { if (!isOp('(')) throw new Error('После ' + k.v + ' нужна скобка'); p++; arg = expr(); close(); }
        return apply(name, arg);
      }
      throw new Error('Неожиданный символ «' + k.v + '»');
    }
    function apply(name, x) {
      if (TRIG.includes(name) && deg) {
        if (name === 'tan' && Math.abs(x % 180) === 90) throw new Error('tan не определён для этого угла');
        x = x * Math.PI / 180;
      }
      return FN[name](x);
    }

    const result = expr();
    if (p < toks.length) throw new Error('Лишний символ «' + toks[p].v + '»');
    if (!Number.isFinite(result)) throw new Error('Результат не определён');
    // убираем «шум» вроде 0.1+0.2=0.30000000000000004 и sin(π)=1.2e-16
    return Math.abs(result) < 1e15 ? +result.toFixed(12) : +result.toPrecision(15);
  }
  S.calc = { evaluate };

  // ---- Интерфейс ----
  const { $ } = S, st = S.storage;
  const KEYS = [['C', 'clear', 'op'], ['⌫', 'back', 'op'], ['(', '('], [')', ')'],
    ['sin', 'sin(', 'fn'], ['cos', 'cos(', 'fn'], ['tan', 'tan(', 'fn'], ['√', '√(', 'fn'],
    ['ln', 'ln(', 'fn'], ['log', 'log(', 'fn'], ['xʸ', '^', 'fn'], ['%', '%', 'fn'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '÷', 'op'], ['4', '4'], ['5', '5'], ['6', '6'], ['×', '×', 'op'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['−', '−', 'op'], ['0', '0'], ['.', '.'], ['π', 'π'], ['+', '+', 'op'], ['=', '=', 'eq']];
  const OPERATORS = ['+', '−', '×', '÷', '^', '%'];
  let expr = '', res = '', fresh = false, deg, hist;

  function render() {
    $('#calcExpr').textContent = expr;
    $('#calcRes').textContent = res || '0';
    $('#calcMode').textContent = deg ? 'Градусы (DEG)' : 'Радианы (RAD)';
    $('#calcModeNote').textContent = 'sin, cos, tan считают в ' + (deg ? 'градусах' : 'радианах');
    const list = $('#calcHist'); list.textContent = '';
    hist.forEach(h => {
      const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('small');
      s.textContent = h.e; b.append(s, '= ' + h.r);
      b.addEventListener('click', () => { expr = h.e; res = h.r; fresh = false; $('#calcErr').textContent = ''; render(); });
      li.appendChild(b); list.appendChild(li);
    });
    $('#calcHistEmpty').hidden = hist.length > 0;
  }

  function press(key) {
    const err = $('#calcErr'); err.textContent = '';
    if (key === 'clear') { expr = ''; res = ''; fresh = false; }
    else if (key === 'back') { expr = expr.replace(/(?:sin|cos|tan|log|ln|√)\($|.$/, ''); fresh = false; }
    else if (key === '=') {
      if (!expr.trim()) return;
      try {
        res = String(evaluate(expr, deg));
        hist = [{ e: expr, r: res }].concat(hist).slice(0, 10); st.set('calc-hist', hist); fresh = true;
      } catch (e) { err.textContent = e.message; }
    } else {
      if (fresh) { expr = OPERATORS.includes(key) ? res : ''; fresh = false; res = ''; } // после «=» оператор продолжает результат
      expr += key;
    }
    render();
  }

  S.modules.push(() => {
    deg = st.get('calc-deg', true);
    hist = st.get('calc-hist', []);
    const grid = $('#calcKeys');
    KEYS.forEach(([label, key, cls]) => {
      const b = document.createElement('button');
      b.textContent = label; b.className = cls || ''; b.type = 'button';
      b.addEventListener('click', () => press(key));
      grid.appendChild(b);
    });
    $('#calcMode').addEventListener('click', () => { deg = !deg; st.set('calc-deg', deg); render(); });
    $('#calcHistClear').addEventListener('click', () => { hist = []; st.set('calc-hist', hist); render(); });
    document.addEventListener('keydown', e => {
      if (S.currentView !== 'calculator' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const k = e.key; let a = null;
      if (/^[0-9.()^%+]$/.test(k)) a = k;
      else if (k === '-') a = '−'; else if (k === '*') a = '×'; else if (k === '/') a = '÷'; else if (k === ',') a = '.';
      else if (k === 'Enter' || k === '=') a = '='; else if (k === 'Backspace') a = 'back'; else if (k === 'Escape' || k === 'Delete') a = 'clear';
      if (a) { e.preventDefault(); press(a); }
    });
    render();
  });
})(window.STB);
