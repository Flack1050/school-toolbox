/* QR-генератор на библиотеке qrcode (CDN), всё рисуется локально в canvas */
(function (S) {
  const { $ } = S, st = S.storage;
  let debounce;

  function generate(manual) {
    const text = $('#qrText').value.trim(), canvas = $('#qrCanvas'), msg = $('#qrMsg');
    const reset = note => { canvas.hidden = true; $('#qrHint').hidden = false; $('#qrDownload').disabled = true; msg.textContent = note; };
    if (!text) return reset(manual ? 'Введите текст или ссылку.' : '');
    if (typeof QRCode === 'undefined') return reset('Библиотека QR-кодов не загрузилась. Проверьте подключение к интернету.');
    QRCode.toCanvas(canvas, text, {
      width: +$('#qrSize').value, margin: 2, errorCorrectionLevel: 'M',
      color: { dark: $('#qrFg').value, light: $('#qrBg').value }
    }).then(() => {
      canvas.hidden = false; $('#qrHint').hidden = true; $('#qrDownload').disabled = false; msg.textContent = '';
    }).catch(() => reset('Текст слишком длинный для QR-кода. Сократите его.'));
  }

  S.modules.push(() => {
    const saved = st.get('qr-opts', {});
    if (saved.size) $('#qrSize').value = saved.size;
    if (saved.fg) $('#qrFg').value = saved.fg;
    if (saved.bg) $('#qrBg').value = saved.bg;
    const save = () => st.set('qr-opts', { size: $('#qrSize').value, fg: $('#qrFg').value, bg: $('#qrBg').value });
    $('#qrText').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => generate(false), 250); });
    ['#qrSize', '#qrFg', '#qrBg'].forEach(sel => $(sel).addEventListener('input', () => { save(); generate(false); }));
    $('#qrMake').addEventListener('click', () => generate(true));
    $('#qrClear').addEventListener('click', () => { $('#qrText').value = ''; generate(false); $('#qrText').focus(); });
    $('#qrDownload').addEventListener('click', () => {
      const a = document.createElement('a'); a.href = $('#qrCanvas').toDataURL('image/png'); a.download = 'qr-code.png'; a.click();
    });
  });
})(window.STB);
