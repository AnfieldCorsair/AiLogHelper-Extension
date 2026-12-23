# Changelog

Все заметные изменения проекта **AiLogHelper**.

Формат основан на [Keep a Changelog](https://keepachangelog.com/), версионирование — [Semantic Versioning](https://semver.org/lang/ru/). Даты указаны в формате ГГГГ-ММ-ДД.

---

## [1.0.0] — 2026-12-22 — AiLogHelper Extension (Alpha)

Первый релиз нового проекта **AiLogHelper**. Расширение создано на базе предшественника — [ArenaAiLogs](https://github.com/AnfieldCorsair/ArenaAiLogs) (версия расширения в его `manifest.json` — `1.2.0`) — и полностью сохраняет его функциональность для `arena.ai` и `chat.lmsys.org`, но построено заново на чистой модульной архитектуре.

### Added

#### Контракт данных `ailog.schema.v1`
- Канонический формат обмена между расширением и настольным анализатором: `schema`, `id`, `source` (platform, url, chat_id, captured_at, extractor), `conversation` (title, mode `direct | side_by_side | multi_variant`, mode_confidence, models, system_instruction, run_settings, tags_hint), `turns[]` (index, role, slot `A|B`, variant_of, variant_index, model_name, created_at, text, format, thoughts[], attachments[], metrics), `battle` (enabled, rounds[]), `diagnostics` (detection_reason, warnings[], stats), `integrity` (content_hash `sha256:…`, turn_count).
- `src/core/schema.js`: билдер, валидатор с адресными ошибками и **собственный синхронный sha256** (без внешних зависимостей и без `crypto.subtle`) — контент-хэш считается только по `turns`, поэтому повторный экспорт неизменённого чата даёт тот же hash (дедупликация и сохранение закладок в анализаторе).
- Опциональные (совместимые) расширения полей: `turns[].plain` (plain-text для TXT/CSV) и `turns[].html` (санитизированный HTML для HTML-экспорта).
- Размышления модели всегда живут отдельно в `turns[].thoughts[]` и никогда не смешиваются с `turns[].text` (для Arena они пусты — мы не додумываем то, чего нет в DOM).

#### Модульная архитектура расширения (`chrome-extension/src/`)
- `src/core/` — `schema.js`, `adapter-base.js` (интерфейс `PlatformAdapter`), `adapter-registry.js` (единственная точка подключения новых платформ), `dom-utils.js`, `html-to-md.js`, `storage.js`, `i18n.js`.
- `src/adapters/arena/` — `selectors.js`, `mode-detector.js`, `index.js`: весь DOM-слой (парсинг Direct/Side-by-Side/carousel-вариантов, rescue-разбор, ручной override, диагностика причин) перенесён из монолита без изменения эвристик.
- `src/exporters/` — `json.js` (`.ailog.json`), `jsonl.js`, `markdown.js`, `txt.js`, `html.js`, `pdf.js`, `csv.js` (CSV+TSV), `clipboard.js` + общий `shared.js`: работают **строго поверх `ailog.schema.v1`** и не обращаются к DOM (кроме рендера PDF).
- `src/background/` — `service-worker.js`, `download-service.js` (data-URI only, без `Blob`/`URL.createObjectURL`), `native-client.js` — заготовка интерфейса Native Messaging (`slh-bridge`) без обязательного права `nativeMessaging`.
- `src/ui/` — изолированный **Shadow DOM** виджет: режим **«Простой»** (по умолчанию: профиль чата, формат, кнопки «Скачать» и «В Inbox») и **«Расширенный»** (override режима, отступы, подписи, полный набор действий, диагностика).
- Точка сборки `src/content.js` (composition root) + воспроизводимая сборка **esbuild** → готовая папка `dist/` для `Load unpacked`.

#### Интеграция с анализатором
- Кнопка **«В Inbox»**: сохраняет канонический `.ailog.json` в `AiLogHelper/inbox/` (Save-диалог не показывается) — zero-config канал для настольного анализатора (`QFileSystemWatcher`).
- Сообщения сервис-воркера `AILOG_PING` / `AILOG_DOWNLOAD` (старые типы `ARENA_EXPORTER_*` по-прежнему принимаются).

#### Форматы экспорта
- Сохранены все форматы и опции v1.2.0: TXT, Markdown, HTML, PDF; стили разделителей (обычный/большой/пустая строка/свой), 5 стилей подписей, выбор действия (весь чат / только запросы / только ответы / левый / правый и т.д.).
- **Новые:** `.ailog.json` (канонический), JSONL (один документ на строку), CSV/TSV (колонки `index, role, side, model_name, variant_index, created_at, text`).

#### Качество и проверки
- `tests/mode-detection.test.js` — все 17 регрессий v1.2.0 перенесены и зелёные (включая «два ответа в Direct-чате», скрытые опции дропдауна, ручной override, rescue-разбор).
- Новые юнит-тесты: `tests/schema.test.js` (sha256 против `node:crypto`, валидатор, variant_of/A-B слоты, отсутствие текста переписки в diagnostics) и `tests/exporters.test.js` (selection-матрица, сепараторы, экранирование/XSS, CSV/JSON/JSONL).
- `tests/static-checks.mjs` — кроссплатформенные статические проверки на Node **вместо** `static-checks.ps1`: Privacy-First (0 `fetch`/`XMLHttpRequest`/`eval`/`new Function`/внешних URL/CDN), минимальные права манифеста, слои (экспортёры без `document.`/`window.` кроме `pdf.js`), фоновый воркер без `Blob`/`createObjectURL`, корректность `dist/`.
- Сводка: **48/48 тестов**, статические проверки — зелёные.

### Changed
- **Ребрендинг:** проект и расширение переименованы из *Arena Chat Exporter* (ArenaAiLogs) в **AiLogHelper Extension**; `manifest.json` (name, description, action title), README, ROADMAP обновлены.
- **Версия:** `1.0.0` — чистый старт нового проекта (Alpha); предыдущая линия ArenaAiLogs завершена на `1.2.0`.
- Интерфейс перенесён в Shadow DOM: стили панели изолированы от страницы, `content.css` сведён к правилам host-элемента.
- Отчёт диагностики: заголовок `AiLogHelper Extension - diagnostics` (структура и отсутствие текста переписки сохранены).
- Настройки: ключ хранения `arenaExporterPreferencesV2` **не изменён** (настройки существующих пользователей сохраняются), добавлено только новое поле `uiMode` (`simple`/`advanced`).
- README: инструкции установки и тестов приведены к новому процессу (`npm run build` → `chrome-extension/dist`).

### Fixed
- Расхождение версий в документации: README указывал `Release version: 1.1.0` при манифесте `1.2.0` → единая версия `1.0.0` (Alpha) во всех документах и манифесте.
- README ссылались на удалённый `static-checks.ps1` → `npm run static-checks`.
- README предлагали загружать папку `chrome-extension` → теперь корректно `chrome-extension/dist` после сборки.

### Removed
- Монолит `chrome-extension/content.js` (2644 строки: парсинг, UI, i18n, экспортёры в одном файле) — заменён модулями `src/`.
- Старый `chrome-extension/background.js` — заменён `src/background/`.
- `tests/static-checks.ps1` (PowerShell-only) и `tests/package.json` — заменены `tests/static-checks.mjs` и корневым `package.json`.

### Security
- Privacy-First закреплён автопроверками: ноль внешних запросов, ноль CDN, ноль телеметрии, `eval`/`new Function` запрещены на уровне статических проверок.
- HTML-экспорт XSS-safe: пользовательский текст экранируется, при извлечении из DOM удаляются `script`/`style`/`iframe`/…, inline-обработчики (`on*`) и `javascript:`-ссылки.
- Диагностика (в документе и на странице) по-прежнему содержит только селекторы, причины и счётчики — без текста переписки (закреплено тестом).
- **Лицензия:** заменена с классического MIT на **MIT + NO CLAUDE (MITNC-1.0)** — MIT с исключением Anthropic PBC и связанных лиц/систем (текст лицензии — в [LICENSE](LICENSE)).

### Совместимость с ArenaAiLogs
- Оригинальный набор тестов ArenaAiLogs прогнан против исходного монолита: **17/17**; тот же набор (перенесённый) против новой сборки: зелёный.
- Полный дифф словаря I18N (en/ru/de/es/pt) «оригинал ⊆ новый»: **0 расхождений значений**, добавлены только 5 новых ключей для UI.
- Эвристики определения режима перенесены дословно (включая sticky-confidence и кэш 400 мс).

### Planned (следующие задачи)

- Настольное приложение **AiLogHelper Analyzer** (эволюция StudioLogHelper): приём `ailog.schema.v1` из расширения (Native Messaging, папка `AiLogHelper/inbox/`, ручной импорт), чтение, поиск и аналитика — логи не только со Студии, любые `ailog`-файлы.
- Адаптеры новых платформ (Google AI Studio, Gemini, DeepSeek, ChatGPT) через `adapter-registry.js` — без изменений ядра.
- Native Messaging (`slh-bridge`, протокол BEGIN/CHUNK/END/ACK ≤512 КБ) после согласования права `nativeMessaging`.
- Минификация `dist/content.js`, кэш профиля в «Простом» режиме, предпросмотр экспорта (см. [ROADMAP.ru.md](ROADMAP.ru.md)).

---

## Предыстория: ArenaAiLogs

[ArenaAiLogs](https://github.com/AnfieldCorsair/ArenaAiLogs) («Arena Chat Exporter», версия расширения в `manifest.json` — `1.2.0`) — предшественник AiLogHelper: монолитный `content.js`, форматы TXT/Markdown/HTML/PDF, эвристики определения режима и jsdom-регрессии. Из его последнего состояния вырос AiLogHelper 1.0.0: код перенесён в модули `src/`, функциональность сохранена.

[1.0.0]: #100--2026-12-22--ailoghelper-extension-alpha
