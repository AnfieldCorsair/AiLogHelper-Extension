"use strict";

// Regression tests for chat-mode detection and parsing (ported from
// ArenaAiLogs v1.2.0 to the AiLogHelper modular architecture).
//
// The bug this suite locks down: Arena renders "here are two answers, pick the
// better one" inside a Direct chat with the same carousel/slide markup that
// Side-by-Side uses. The old detector answered "Side-by-Side" for any carousel,
// which broke the parse. These tests build synthetic DOM snapshots of both
// layouts and assert the detected mode, the parsed structure and the rendered
// exports.
//
// Run: cd chrome-extension && npm install && npm test

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  loadExtension,
  shadow,
  detect,
  parse,
  extract,
  readSrcCombined,
  SRC_DIR,
  listSrcFiles,
  directSinglePage,
  directTwoAnswersPage,
  sideBySidePage,
  sideBySideNamedPage,
  noHeaderSharedPage,
  noHeaderDistinctPage,
  hiddenOptionsPage
} = require("./fixtures.js");

test("direct chat without carousel is detected as direct", () => {
  const harness = loadExtension(directSinglePage);
  const detection = detect(harness);

  assert.equal(detection.mode, "direct");
  assert.equal(detection.confidence, "high");
  assert.equal(detection.reason, "mode-selector-label");
});

test("two answers in a direct chat are NOT reported as side-by-side", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const detection = detect(harness);

  assert.equal(detection.mode, "direct", "mode selector says Direct chat, carousel is only answer variants");
  assert.equal(detection.confidence, "high");
});

test("two answers in a direct chat keep every answer in the export", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const chat = parse(harness);

  assert.equal(chat.mode, "direct");
  assert.equal(chat.messages.length, 3, "user message + two candidate answers");
  assert.equal(chat.messages[1].role, "assistant");
  assert.equal(chat.messages[1].variant.total, 2);
  assert.equal(chat.messages[2].variant.index, 2);
  assert.match(chat.messages[1].text, /First candidate answer/);
  assert.match(chat.messages[2].text, /Second candidate answer/);

  const { doc } = extract(harness);
  const transcript = harness.internals.buildTranscript(doc, "direct-full", "generic");
  assert.equal(transcript.entries.length, 3);
  assert.equal(transcript.entries[1].label, "AI (option 1 of 2)");
  assert.equal(transcript.entries[2].label, "AI (option 2 of 2)");

  const txt = harness.internals.renderTxt(doc, {
    action: "direct-full",
    naming: "generic",
    includeSeparators: true,
    separatorStyle: "line"
  });
  assert.match(txt, /First candidate answer/);
  assert.match(txt, /Second candidate answer/);
  assert.doesNotMatch(txt, /Left model|Right model/);
});

test("side-by-side chat stays side-by-side and keeps left/right", () => {
  const harness = loadExtension(sideBySidePage);
  const detection = detect(harness);
  assert.equal(detection.mode, "battle");
  assert.equal(detection.confidence, "high");

  const chat = parse(harness);
  assert.equal(chat.mode, "battle");
  assert.equal(chat.rounds.length, 1);
  assert.equal(chat.rounds[0].left.modelName, "Model A");
  assert.equal(chat.rounds[0].right.modelName, "Model B");
  assert.equal(chat.rounds[0].left.side, "left");
  assert.equal(chat.rounds[0].right.side, "right");
});

test("side-by-side with real model names is still detected", () => {
  const harness = loadExtension(sideBySideNamedPage);
  assert.equal(detect(harness).mode, "battle");
});

test("carousel without a mode label but with identical models is direct", () => {
  const harness = loadExtension(noHeaderSharedPage);
  const detection = detect(harness);

  assert.equal(detection.mode, "direct");
  assert.equal(detection.reason, "shared-slide-models");
});

test("carousel without a mode label but with distinct models is side-by-side", () => {
  const harness = loadExtension(noHeaderDistinctPage);
  const detection = detect(harness);

  assert.equal(detection.mode, "battle");
  assert.equal(detection.reason, "distinct-slide-models");
});

test("hidden dropdown options do not break mode detection", () => {
  const harness = loadExtension(hiddenOptionsPage);
  const detection = detect(harness);

  assert.equal(detection.mode, "direct");
});

test("manual mode override wins over every heuristic", () => {
  const harness = loadExtension(sideBySidePage);
  harness.internals.state.preferences.modeOverride = "direct";

  const detection = detect(harness);
  assert.equal(detection.mode, "direct");
  assert.equal(detection.confidence, "manual");
  assert.equal(detection.reason, "manual-override");

  // The rescue parser still produces a usable export instead of failing.
  const chat = parse(harness);
  assert.ok(chat.messages.length > 0);
});

test("battle chat forced to direct keeps the answers reachable", () => {
  const harness = loadExtension(sideBySidePage);
  harness.internals.state.preferences.modeOverride = "direct";

  const chat = parse(harness);
  assert.equal(chat.mode, "direct");
  assert.equal(chat.messages.length, 3, "both slides are exported as answer variants");
});

test("direct chat forced to battle falls back to the direct parser", () => {
  const harness = loadExtension(directSinglePage);
  harness.internals.state.preferences.modeOverride = "battle";

  const chat = parse(harness);
  assert.ok(chat.messages.length > 0, "export must not fail when the override is wrong");
  assert.match(harness.internals.state.parseNote, /fallback/);
});

test("diagnostics report answers the question 'why this mode?'", () => {
  const harness = loadExtension(directTwoAnswersPage);
  detect(harness);
  harness.internals.render();

  const report = harness.internals.buildDiagnosticsReport();
  assert.match(report, /detected mode: direct/);
  assert.match(report, /reason: mode-selector-label/);
  assert.match(report, /carousels: 1/);
  assert.match(report, /signals:/);
});

test("diagnostics report never contains user chat text", () => {
  const harness = loadExtension(directTwoAnswersPage);
  harness.internals.render();

  const report = harness.internals.buildDiagnosticsReport();
  assert.doesNotMatch(report, /Explain closures/);
  assert.doesNotMatch(report, /First candidate answer/);
  assert.doesNotMatch(report, /Second candidate answer/);
});

test("panel exposes the mode override and diagnostics controls", () => {
  const harness = loadExtension(directTwoAnswersPage);
  harness.internals.render();

  const root = harness.document.querySelector("#arena-exporter-root");
  assert.ok(root, "export panel is mounted");

  const modeSelect = shadow(harness, '[name="arena-exporter-mode"]');
  assert.ok(modeSelect, "Chat mode selector exists");
  assert.deepEqual(
    Array.from(modeSelect.options).map((option) => option.value),
    ["auto", "direct", "battle"]
  );
  assert.equal(modeSelect.value, "auto");

  const toggle = shadow(harness, ".arena-exporter-link-button");
  assert.ok(toggle, "diagnostics toggle exists");

  const badge = shadow(harness, ".arena-exporter-badge");
  assert.match(badge.textContent, /Direct/);
});

test("switching the mode override re-detects the chat immediately", () => {
  const harness = loadExtension(sideBySidePage);
  harness.internals.render();

  const root = harness.document.querySelector("#arena-exporter-root");
  const modeSelect = root.shadowRoot.querySelector('[name="arena-exporter-mode"]');
  assert.match(root.shadowRoot.querySelector(".arena-exporter-badge").textContent, /Side-by-Side/);

  modeSelect.value = "direct";
  modeSelect.dispatchEvent(new harness.window.Event("change"));

  assert.equal(harness.internals.state.preferences.modeOverride, "direct");
  assert.equal(harness.internals.state.mode, "direct");
  assert.match(root.shadowRoot.querySelector(".arena-exporter-badge").textContent, /Direct/);
});

test("html export of two answers does not draw a side-by-side grid", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const html = harness.internals.renderHtml(doc, { action: "direct-full", naming: "generic" });

  assert.match(html, /First candidate answer/);
  assert.match(html, /Second candidate answer/);
  assert.match(html, /option 1 of 2/);
  assert.doesNotMatch(html, /class="battle-grid"/);
  assert.doesNotMatch(html, /class="message assistant-message (left|right)-message"/);
});

test("simple view is the default and offers Download + To Inbox", () => {
  const harness = loadExtension(directSinglePage);
  harness.internals.render();

  const root = harness.document.querySelector("#arena-exporter-root");
  assert.equal(root.dataset.uimode, "simple");

  const download = shadow(harness, '[data-export-action="auto-full"]');
  assert.ok(download, "simple Download button exists");
  const inbox = shadow(harness, '[data-export-action="inbox"]');
  assert.ok(inbox, "To Inbox button exists");

  // Advanced-only controls are present in the DOM (hidden by CSS view rules).
  assert.ok(root.shadowRoot.querySelector('[name="arena-exporter-mode"]'));
  assert.ok(root.shadowRoot.querySelector(".arena-exporter-actions"));
});

test("view toggle switches between simple and advanced", () => {
  const harness = loadExtension(directSinglePage);
  harness.internals.render();

  const root = harness.document.querySelector("#arena-exporter-root");
  const viewButton = shadow(harness, ".arena-exporter-view-toggle");
  assert.match(viewButton.textContent, /Advanced/);

  viewButton.click();
  assert.equal(root.dataset.uimode, "advanced");

  viewButton.click();
  assert.equal(root.dataset.uimode, "simple");
});

test("every i18n key used by the code exists in all languages", () => {
  const harness = loadExtension(directSinglePage);
  const { I18N } = harness.internals;
  const usedKeys = new Set();
  const keyPattern = /\bt\("([a-zA-Z0-9._]+)"/g;

  listSrcFiles().forEach((file) => {
    const source = fs.readFileSync(file.abs, "utf8");
    let match = keyPattern.exec(source);
    while (match) {
      usedKeys.add(match[1]);
      match = keyPattern.exec(source);
    }
  });

  assert.ok(usedKeys.size > 30, "key scan must find the i18n usages");

  Object.keys(I18N).forEach((language) => {
    const missing = [...usedKeys].filter((key) => !(key in I18N[language]));
    assert.deepEqual(missing, [], `language "${language}" is missing keys`);
  });
});

test("pages without a chat area or timeline do not crash the panel", () => {
  const harness = loadExtension("<main><h1>Arena</h1></main>");
  const detection = harness.internals.detectChatMode(null);
  assert.equal(detection.confidence, "low");
  assert.equal(harness.internals.render(), false);

  const emptyPage = loadExtension(
    `<div id="chat-area"><ol></ol><form><textarea name="message"></textarea><div class="flex justify-between gap-4"><span>x</span></div></form></div>`
  );
  assert.equal(emptyPage.internals.render(), true, "panel still mounts on an empty chat");
  assert.equal(emptyPage.internals.detectChatMode(emptyPage.document.querySelector("#chat-area")).mode, "direct");
  assert.throws(() => emptyPage.internals.parseCurrentChat(), /No exportable chat messages|не найдены/i);
});

test("source tree keeps the detection heuristics in the arena adapter", () => {
  const combined = readSrcCombined();
  assert.ok(combined.includes("detectChatMode"), "detectChatMode lives in src/");
  assert.ok(combined.includes("MODE_LABEL_PATTERNS"), "MODE_LABEL_PATTERNS lives in src/");
  assert.ok(combined.includes("collectAssistantAnswerNodes"), "carousel collection lives in src/");
  assert.ok(!combined.includes("eval("), "no eval() anywhere in src/");
  assert.ok(SRC_DIR.endsWith("src"));
});
