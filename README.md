# AiLogHelper Extension

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

**AiLogHelper** — локальная (Privacy-First) экосистема для экспорта, хранения, чтения, поиска и аналитики диалогов с ИИ-платформами. В проекте два модуля:

1. **AiLogHelper Extension** (этот репозиторий) — Manifest V3 расширение для Chrome/Chromium/Brave. Экспортирует чаты в единый формат `ailog.schema.v1`. Сегодня работает с `arena.ai` и `chat.lmsys.org`; следующие адаптеры — Google AI Studio, Gemini, DeepSeek, ChatGPT (подключаются через реестр адаптеров без изменений ядра).
2. **AiLogHelper Analyzer** (настольное приложение, PyQt6 + CLI — в разработке) — принимает логи от расширения (Native Messaging, папка `AiLogHelper/inbox/`, ручной импорт) и файлы с диска, даёт режим чтения «Книга», гибридный поиск, проекты и аналитику. Работает с любыми `ailog`-файлами — не только со Студии и не только с Арены.

- English README: [README.en.md](README.en.md)
- Русская версия: [README.ru.md](README.ru.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- English roadmap: [ROADMAP.en.md](ROADMAP.en.md)
- Дорожная карта: [ROADMAP.ru.md](ROADMAP.ru.md)


# 🛡️ Security & Privacy / Безопасность

This extension is built with a "Privacy First" approach.
Данное расширение разработано с приоритетом на конфиденциальность.

- [English: Security Details](README.en.md#-security--privacy-audit)
- [Русский: Детали безопасности](README.ru.md#-безопасность-и-аудит)

# Assets

- Side-By-Side
<img width="1146" height="714" alt="side-by-side" src="https://github.com/user-attachments/assets/7a1b5712-6411-4217-b07f-730a035dea30" />

- Direct-Mode
<img width="1138" height="690" alt="direct-mode" src="https://github.com/user-attachments/assets/b10bbc86-0466-471e-8b0c-ed78b3646874" />


Release version: `1.0.0` (Alpha).

# License / Лицензия

[MITNC-1.0](LICENSE) (`LicenseRef-MITNC-1.0`): [English](README.en.md#license) · [Русский](README.ru.md#лицензия)
