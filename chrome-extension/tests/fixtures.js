"use strict";

// Shared jsdom harness and synthetic Arena page fixtures for the test suite.

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");

const DIST_BUNDLE = path.join(__dirname, "..", "dist", "content.js");
const SRC_DIR = path.join(__dirname, "..", "src");

function loadExtension(bodyHtml, options = {}) {
  const dom = new JSDOM(
    `<!doctype html><html><head><title>arena</title></head><body>${bodyHtml}</body></html>`,
    {
      url: options.url || "https://arena.ai/chat/test-chat",
      runScripts: "outside-only",
      pretendToBeVisual: true
    }
  );

  const { window } = dom;
  window.chrome = {
    runtime: {
      lastError: null,
      sendMessage: (_message, callback) => {
        if (callback) {
          callback({ ok: true, phase: "ready" });
        }
      },
      getManifest: () => ({ version: "1.0.0" })
    },
    storage: {
      local: {
        get: (_key, callback) => callback({}),
        set: () => {}
      }
    }
  };

  // The real libraries are not needed: only the text extraction path is used.
  window.TurndownService = class {
    turndown(node) {
      return (node.textContent || "").trim();
    }

    plainText(node) {
      return (node.textContent || "").trim();
    }
  };
  window.html2pdf = () => ({
    from() {
      return this;
    },
    set() {
      return this;
    },
    outputPdf() {
      return Promise.resolve(new window.Blob([]));
    }
  });
  window.TextEncoder = TextEncoder;
  Object.defineProperty(window.navigator, "clipboard", {
    configurable: true,
    value: { writeText: async () => {} }
  });

  const bundleSource = fs.readFileSync(DIST_BUNDLE, "utf8");
  window.eval(bundleSource);

  const internals = window.__arenaExporterInternals;
  assert.ok(internals, "content bundle must expose __arenaExporterInternals for tests");

  return { window, internals, document: window.document };
}

/** The widget lives in a Shadow DOM — pierce it for assertions. */
function shadow(harness, selector) {
  const root = harness.document.querySelector("#arena-exporter-root");
  assert.ok(root, "export panel host is mounted");
  const found = root.shadowRoot.querySelector(selector);
  assert.ok(found, `element not found in shadow root: ${selector}`);
  return found;
}

function detect(harness) {
  harness.internals.invalidateAnalysisCache();
  const chatArea = harness.document.querySelector("#chat-area");
  return harness.internals.detectChatMode(chatArea);
}

function parse(harness) {
  harness.internals.invalidateAnalysisCache();
  return harness.internals.parseCurrentChat();
}

function extract(harness) {
  harness.internals.invalidateAnalysisCache();
  return harness.internals.extractDoc();
}

function listSrcFiles(dir = SRC_DIR, prefix = "") {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  entries.forEach((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...listSrcFiles(path.join(dir, entry.name), rel));
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      files.push({ rel, abs: path.join(dir, entry.name) });
    }
  });

  return files;
}

function readSrcCombined() {
  return listSrcFiles()
    .map((file) => fs.readFileSync(file.abs, "utf8"))
    .join("\n");
}

/** JSON round-trip so deepEqual comparisons cross the jsdom realm boundary. */
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

// ---------------------------------------------------------------- fixtures ---

const USER_ITEM = `
  <li>
    <div class="bg-surface-raised"><div class="prose"><p>Explain closures</p></div></div>
  </li>`;

function assistantItem(modelName, text) {
  return `
  <li>
    <div class="bg-surface-primary">
      <button class="font-mono"><span class="truncate">${modelName}</span></button>
      <div class="prose"><p>${text}</p></div>
    </div>
  </li>`;
}

function slide(modelName, text) {
  return `
    <div aria-roledescription="slide">
      <span class="font-mono text-xs font-medium"><span class="truncate">${modelName}</span></span>
      <div class="bg-surface-primary"><div class="prose"><p>${text}</p></div></div>
    </div>`;
}

function carouselItem(slidesHtml) {
  return `
  <li>
    <div aria-roledescription="carousel">${slidesHtml}</div>
  </li>`;
}

function modeSelector(label, extra = "") {
  return `<header><button role="combobox"><p>${label}</p></button>${extra}</header>`;
}

function page({ header = "", timelineItems = "", withComposer = true }) {
  return `
    ${header}
    <main>
      <div id="chat-area">
        <ol class="flex flex-col">${timelineItems}</ol>
        ${
          withComposer
            ? `<form><textarea name="message"></textarea><div class="flex justify-between gap-4"><span>x</span></div></form>`
            : ""
        }
      </div>
    </main>`;
}

const directSinglePage = page({
  header: modeSelector("Direct chat"),
  timelineItems: USER_ITEM + assistantItem("gpt-5", "A closure captures its scope.")
});

// The reported bug: two candidate answers from ONE model inside a Direct chat.
const directTwoAnswersPage = page({
  header: modeSelector("Direct chat"),
  timelineItems:
    USER_ITEM +
    carouselItem(
      slide("gpt-5", "First candidate answer") + slide("gpt-5", "Second candidate answer")
    )
});

const sideBySidePage = page({
  header: modeSelector("Side by side"),
  timelineItems: USER_ITEM + carouselItem(slide("Model A", "Left answer") + slide("Model B", "Right answer"))
});

const sideBySideNamedPage = page({
  header: modeSelector("Side by side"),
  timelineItems:
    USER_ITEM + carouselItem(slide("claude-sonnet-4.5", "Left answer") + slide("gpt-5", "Right answer"))
});

const noHeaderSharedPage = page({
  timelineItems: USER_ITEM + carouselItem(slide("gpt-5", "One") + slide("gpt-5", "Two"))
});

const noHeaderDistinctPage = page({
  timelineItems: USER_ITEM + carouselItem(slide("claude-sonnet-4.5", "Left") + slide("gpt-5", "Right"))
});

// A closed dropdown that still keeps its option list in the DOM next to the
// current value must not flip the mode to Side-by-Side.
const hiddenOptionsPage = page({
  header: `<header>
      <button role="combobox">
        <p>Direct chat</p>
        <div role="listbox" hidden><p>Side by side</p><p>Battle</p></div>
      </button>
    </header>`,
  timelineItems:
    USER_ITEM + carouselItem(slide("gpt-5", "First candidate answer") + slide("gpt-5", "Second candidate answer"))
});

module.exports = {
  SRC_DIR,
  DIST_BUNDLE,
  loadExtension,
  shadow,
  detect,
  parse,
  extract,
  plain,
  listSrcFiles,
  readSrcCombined,
  USER_ITEM,
  assistantItem,
  slide,
  carouselItem,
  modeSelector,
  page,
  directSinglePage,
  directTwoAnswersPage,
  sideBySidePage,
  sideBySideNamedPage,
  noHeaderSharedPage,
  noHeaderDistinctPage,
  hiddenOptionsPage
};
