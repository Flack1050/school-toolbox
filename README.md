# School Toolbox

Набор учебных инструментов в одном приложении. Работает целиком в браузере: без бэкенда, баз данных, регистрации и платных API.

- **Pomodoro Timer**: 25/5/15 минут с настройкой, круговой индикатор, звук, счётчик сессий за день. Время считается по меткам `Date.now()`, поэтому таймер не отстаёт в фоновой вкладке.
- **QR Generator**: текст или ссылка, размер, цвета, скачивание PNG.
- **File Converter**: PNG ⇄ JPG ⇄ WEBP через Canvas, drag and drop, размеры до и после. При конвертации в JPG прозрачность заменяется белым фоном.
- **Smart Calculator**: свой парсер выражений (без `eval`), скобки, `^`, `√`, `%`, sin/cos/tan (переключатель градусы/радианы), ln, log, история, ввод с клавиатуры.

Стек: HTML5, CSS3, Vanilla JS (ES6+), LocalStorage, Canvas API, Web Audio API. Единственная внешняя зависимость: [qrcode](https://github.com/soldair/node-qrcode) 1.5.4 через CDN jsDelivr (нужна только для QR Generator).

## Структура

```
school-toolbox/
├── index.html
├── assets/
│   ├── css/   style.css, layout.css, components.css, tools.css
│   ├── js/    storage.js, navigation.js, pomodoro.js, qr-generator.js,
│   │          file-converter.js, calculator.js, app.js
│   └── icons/ favicon.svg
├── .nojekyll
├── LICENSE
└── README.md
```

Все пути относительные, навигация построена на `#hash`, поэтому сайт работает в подпапке репозитория (`https://<user>.github.io/<repo>/`).

## Запуск локально

Вариант 1: открыть `index.html` двойным кликом.

Вариант 2: поднять локальный сервер из папки проекта:

```
python -m http.server 8000
```

и открыть http://localhost:8000.

## Публикация на GitHub Pages

1. Создайте репозиторий на GitHub (например, `school-toolbox`) и загрузите в него содержимое папки проекта так, чтобы `index.html` лежал в корне репозитория.
2. Откройте **Settings → Pages**.
3. В разделе **Build and deployment** выберите **Source: Deploy from a branch**, ветку `main` и папку `/ (root)`, нажмите **Save**.
4. Через 1–2 минуты сайт появится по адресу `https://<user>.github.io/<repo>/`.

Файл `.nojekyll` отключает обработку Jekyll, дополнительная сборка не нужна.

## Хранение данных

Всё хранится в LocalStorage вашего браузера (ключи с префиксом `stb:`): тема, длительности Pomodoro, счётчик сессий, параметры QR, история калькулятора. «Настройки → Сбросить все данные» удаляет их.

## Лицензия

MIT
