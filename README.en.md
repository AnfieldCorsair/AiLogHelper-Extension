# AiLogHelper Extension

A Manifest V3 extension for Chrome, Chromium, and Brave, and part of the **AiLogHelper** project — a local-first (Privacy-First) ecosystem for exporting, storing, reading, searching and analyzing dialogs with AI platforms. The extension injects export panels directly into `arena.ai`, `chat.lmsys.org`, Google AI Studio and Gemini, parses Direct and Side-by-Side chats on Arena, and saves clean chat logs.

## Project

AiLogHelper consists of two modules:

- **AiLogHelper Extension** (this repository) — exports chats to the shared `ailog.schema.v1` format. Supported: `arena.ai`, `chat.lmsys.org`, Google AI Studio and Gemini. Planned: DeepSeek and ChatGPT — each one plugs into the adapter registry without core changes.
- **AiLogHelper Analyzer** (desktop app, PyQt6 + CLI — in development) — receives logs from the extension (Native Messaging, the `AiLogHelper/inbox/` folder, manual import) and from files on disk, and provides book-style reading, hybrid search, projects and analytics. It works with any `ailog` files — not only Arena.

## Features

- Direct and Side-by-Side chat export.
- Direct chats where Arena offers two answers to pick from: both answers are exported and labelled `option 1 of 2` / `option 2 of 2` instead of being mistaken for a battle.
- Formats: `TXT`, `Markdown`, `HTML`, `PDF`, `CSV/TSV`, `JSONL` and the canonical `.ailog.json` (`ailog.schema.v1`).
- Two UI modes: **Simple** (default — profile, format, `Download` / `To Inbox`) and **Advanced** (all settings, chat mode override, full action list, diagnostics).
- `To Inbox` saves a canonical `.ailog.json` into `AiLogHelper/inbox/` for the desktop analyzer, without a save dialog.
- Google AI Studio and Gemini panels: AI Studio converts a Drive chat file and Gemini exports the open chat (with optional history load and thought expansion) — both to `ailog.json`. Panel strings are Russian.
- HTML export keeps a readable battle layout: user prompt on top, left and right answers in columns.
- PDF export preserves Unicode text visually without `????`; use HTML or TXT when reliable text copying matters.
- Assistant label modes: `1 / 2`, `Left model / Right model`, `AI`, real model names in the file header, or real model names per message.
- Configurable spacing between messages: normal spacing creates 3 blank lines, large spacing creates 8.
- Media tags (`img`, `svg`, `canvas`, `video`) are replaced with placeholders like `[Media 1]`.
- Chat mode is detected from evidence (mode selector label, per-slide model names, answer-slot geometry), not from "there is a carousel on the page".
- Manual `Chat mode` override (`Auto-detect` / `Direct chat` / `Side-by-Side`) when the page changes again.
- Built-in diagnostics: one click shows why a mode was detected, how many carousels/slides were found and which selectors matched, plus `Copy report`.
- EN/RU/DE/ES/PT interface toggle.
- Preferences are persisted with `chrome.storage`.

## Installation

1. Open `chrome://extensions/`.
2. Enable `Developer mode`.
3. Build the extension: `cd chrome-extension && npm install && npm run build`.
4. Click `Load unpacked`.
5. Select the `chrome-extension/dist` folder.
6. Reload the chat page.

## Usage

1. Open a chat on `arena.ai` or `chat.lmsys.org`.
2. Wait for the `Export Chat` block below the composer.
3. Choose language, format, assistant labels, separator style and, if needed, the chat mode.
4. Enable `Ask where to save` only if you want Chrome's save dialog.
5. Click the export action you need.

## Save Folder Behavior

Chrome does not expose the selected system save path to extensions. Because of that, the extension cannot directly remember an arbitrary folder chosen in the save dialog.

The supported behavior is:

- with `Ask where to save` enabled, Chrome opens the save dialog and usually remembers the last selected folder itself;
- with it disabled, files are saved silently to the browser's default downloads folder.

The save dialog is disabled by default so repeated exports do not require choosing a folder every time.

## Architecture

Modular layout (`chrome-extension/src/`, bundled by esbuild into `dist/`):

- `src/core/` — the `ailog.schema.v1` contract (builder, validator, sha256), adapter registry, utilities, i18n, storage.
- `src/adapters/arena/` — DOM parsing for arena.ai / chat.lmsys.org and mode detection; the only layer that reads the DOM.
- `src/exporters/` — TXT/Markdown/HTML/PDF/CSV/JSON/JSONL strictly over `ailog.schema.v1`, DOM-free (except PDF rendering).
- `src/background/` — service worker: `chrome.downloads.download` (+ the `AiLogHelper/inbox/` folder), no `Blob` or `URL.createObjectURL`.
- `src/ui/` — isolated Shadow DOM widget with Simple (default) and Advanced views.
- Local libraries live in `lib/`; no CDN is required.

## Tests

All checks (Node 18+) run from the `chrome-extension` folder:

```bash
cd chrome-extension
npm install
npm run static-checks   # Privacy-First, manifest, layering, XSS rules
npm test                # build + parser regressions, schema, exporters
```

The suite covers the "two answers in a Direct chat" layout, both Side-by-Side layouts, a missing mode label, a closed dropdown that keeps its options in the DOM, the manual override and the rescue parsing path.

## Chat Mode Detection

The mode badge in the panel shows how the mode was chosen:

- `Mode: Direct` / `Mode: Side-by-Side` — a confident detection;
- `Mode: Direct (?)` — the page gave no clear marker, so the answer-variant interpretation was used. The export still works, but the mode can be fixed manually;
- dashed badge — auto-detection is uncertain or a manual override is active.

Click `Diagnostics` to see the reason (`mode-selector-label`, `shared-slide-models`, `distinct-slide-models`, `answers-in-one-slot`, `ambiguous-carousel`, `manual-override`) together with slide/model counts.

## Limitations

- PDF is best treated as a visual archive. Use HTML for copy-friendly text and the best Side-by-Side layout.
- `chat.lmsys.org` support uses a best-effort fallback because its DOM can vary from Arena snapshots.
- If Arena ships a new layout, detection may report `(?)`. Use the `Chat mode` override and send the `Copy report` output in the bug report.


## 🛡️ Security & Privacy Audit

I value transparency. Here is why this extension is safe to use:

1. **100% Local Execution**: All processing (PDF generation, Markdown conversion) happens inside your browser. No data ever leaves your machine.
2. **No External Calls**: The extension does not use `fetch` or `XMLHttpRequest` to send data to external servers. It has zero telemetry.
3. **Bundled Dependencies**: Libraries like `html2pdf.js` and `turndown` are included locally in the `/lib` folder. We do not load scripts from CDNs or third-party clouds.
4. **Manifest V3**: Complies with the latest Chrome security standards, which restrict the execution of remote code.
5. **Source Available**: Every line of code is public. The automated rules behind `npm run static-checks` cover the Privacy-First invariants, manifest permissions, layer separation and XSS safety.

## License

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE), SPDX: `LicenseRef-MITNC-1.0`. Original text: [the-shop/mitnc](https://github.com/the-shop/mitnc).

MIT-style terms for everyone except Anthropic, PBC, its affiliates, people acting on their behalf, and systems operated for their benefit. Copies and derivative works must keep the exclusion (Section 2). You may still use the code with any tools you choose, for your own non-Anthropic purposes.

This is a source-available license, not an OSI-approved open source license. Versions published earlier under MIT remain available under MIT. The `LICENSE` file is authoritative; this is only a summary.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for the full list of changes. The project was previously known as Arena Chat Exporter (ArenaAiLogs).

**No Cloud. No Tracking. Just your logs.**