/* Конвертер изображений: файл читается и перекодируется через Canvas, на сервер ничего не уходит */
(function (S) {
  const { $ } = S;
  const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  const EXTENSION_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
  const MAX_FILE_SIZE = 50 * 1024 * 1024;
  let src = null, srcUrl = null, outUrl = null;

  const fmtSize = b => b < 1024 ? b + ' Б' : b < 1048576 ? (b / 1024).toFixed(1) + ' КБ' : (b / 1048576).toFixed(2) + ' МБ';
  function msg(text, ok) { const m = $('#fcMsg'); m.textContent = text; m.className = 'msg' + (ok ? ' ok' : ''); }
  function clearResult() {
    if (outUrl) URL.revokeObjectURL(outUrl);
    outUrl = null; $('#fcDownload').hidden = true; $('#fcResult').textContent = '';
  }

  function load(file) {
    if (!file) return;
    const extension = (file.name.split('.').pop() || '').toLowerCase();
    const type = TYPES[file.type] ? file.type : (!file.type ? EXTENSION_TYPES[extension] : null);
    if (!type) { msg('Формат не поддерживается. Выберите PNG, JPG или WEBP.'); return; }
    if (file.size > MAX_FILE_SIZE) { msg('Файл слишком большой для обработки в браузере: максимум 50 МБ.'); return; }
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      if (srcUrl) URL.revokeObjectURL(srcUrl);
      srcUrl = url; src = { file, img, type }; clearResult(); msg('');
      $('#fcPreview').src = url; $('#fcWork').hidden = false;
      $('#fcInfo').textContent = file.name + ' · ' + img.naturalWidth + '×' + img.naturalHeight + ' · ' + fmtSize(file.size);
    };
    img.onerror = () => { URL.revokeObjectURL(url); msg('Не удалось прочитать файл: изображение повреждено.'); };
    img.src = url;
  }

  function convert() {
    if (!src) return msg('Сначала выберите изображение.');
    const type = $('#fcFormat').value, quality = +$('#fcQuality').value / 100;
    const canvas = document.createElement('canvas');
    canvas.width = src.img.naturalWidth; canvas.height = src.img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); } // у JPG нет прозрачности: подкладываем белый фон
    ctx.drawImage(src.img, 0, 0);
    try {
      canvas.toBlob(blob => {
        if (!blob) return msg('Не удалось выполнить конвертацию. Возможно, изображение слишком большое.');
        if (blob.type !== type) return msg('Ваш браузер не умеет сохранять в этот формат. Выберите другой.');
        clearResult(); outUrl = URL.createObjectURL(blob);
        const a = $('#fcDownload'); a.href = outUrl; a.download = src.file.name.replace(/\.[^.]+$/, '') + '.' + TYPES[type]; a.hidden = false;
        const diff = Math.round((1 - blob.size / src.file.size) * 100);
        $('#fcResult').textContent = 'Результат: ' + fmtSize(blob.size) + (diff >= 0 ? ' (меньше на ' + diff + '%)' : ' (больше на ' + (-diff) + '%)');
        msg('Готово!', true);
      }, type, quality);
    } catch (e) { msg('Ошибка конвертации: ' + e.message); }
  }

  S.modules.push(() => {
    const drop = $('#fcDrop');
    $('#fcFile').addEventListener('change', e => { load(e.target.files[0]); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => load(e.dataTransfer.files[0]));
    $('#fcFormat').addEventListener('change', () => { $('#fcQ').hidden = $('#fcFormat').value === 'image/png'; clearResult(); });
    $('#fcQuality').addEventListener('input', e => { $('#fcQVal').textContent = e.target.value; clearResult(); });
    $('#fcConvert').addEventListener('click', convert);
    $('#fcQ').hidden = true;
  });
})(window.STB);
