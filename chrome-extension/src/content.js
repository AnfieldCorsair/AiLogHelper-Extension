"use strict";

// AiLogHelper Extension — content entry point (composition root).
//
// Wires: adapter registry -> arena adapter -> Shadow DOM widget -> exporters.
// All parsing lives in the adapter, all rendering in exporters, all UI in the
// widget; this file only coordinates them.

import { findAdapter, registerAdapter } from "./core/adapter-registry.js";
import { arenaAdapter, MODE, MODE_OVERRIDE, CONFIDENCE, invalidateAnalysisCache } from "./adapters/arena/index.js";
import { SELECTORS, getHostKind, getTimelineItems } from "./adapters/arena/selectors.js";
import { detectChatMode, detectMode, resolveMode, analyzeChatStructure, readModeLabelEvidence, getCachedEvidence } from "./adapters/arena/mode-detector.js";
import { DEFAULT_PREFERENCES, INBOX_DIR, loadPreferences, savePreferences, UI_MODE } from "./core/storage.js";
import { I18N, setLanguage, t } from "./core/i18n.js";
import { slugify } from "./core/dom-utils.js";
import { createWidget } from "./ui/widget.js";
import { FORMAT, buildEntries, dataUriFromString } from "./exporters/shared.js";
import { renderTxt } from "./exporters/txt.js";
import { renderMarkdown } from "./exporters/markdown.js";
import { renderHtml } from "./exporters/html.js";
import { renderPdfDataUri } from "./exporters/pdf.js";
import { renderJson } from "./exporters/json.js";
import { renderJsonl } from "./exporters/jsonl.js";
import { renderCsv } from "./exporters/csv.js";
import { copyText } from "./exporters/clipboard.js";
import { buildAiLog, computeContentHash, makeConversationId, sha256Hex, validateAiLog, SCHEMA_ID } from "./core/schema.js";

registerAdapter(arenaAdapter);

const state = {
  root: null,
  mode: null,
  modeConfidence: null,
  modeReason: null,
  detection: null,
  parseNote: "",
  busy: false,
  preferences: { ...DEFAULT_PREFERENCES }
};

// The widget is created synchronously so render() works before the
// asynchronous preference load resolves (tests and early MutationObserver
// ticks both rely on this).
const widget = createWidget(createWidgetCallbacks(), state.preferences);

function activeAdapter() {
  try {
    return findAdapter(new URL(location.href));
  } catch (error) {
    return null;
  }
}

function previousForDetection() {
  if (!state.mode) {
    return null;
  }

  return { mode: state.mode, confidence: state.modeConfidence, reason: state.modeReason };
}

function extensionVersion() {
  try {
    return chrome.runtime?.getManifest?.()?.version || "dev";
  } catch (error) {
    return "dev";
  }
}

function runtimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const lastError = chrome.runtime.lastError;
      if (lastError) {
        reject(new Error(lastError.message));
        return;
      }

      resolve(response);
    });
  });
}

function timestampForFilename() {
  return new Date()
    .toISOString()
    .replace(/:/g, "-")
    .replace(/\..+$/, "");
}

function buildFilename(doc, actionId, format) {
  const extension = format === FORMAT.MD ? "md" : format;
  const mode = doc.conversation.mode === "side_by_side" ? MODE.BATTLE : MODE.DIRECT;
  const parts = [
    "arena-chat-export",
    location.hostname.replace(/\./g, "-"),
    mode,
    actionId
  ];

  if (mode === MODE.DIRECT) {
    const modelPart = slugify(doc.conversation.models[0] || "");
    if (modelPart) {
      parts.push(modelPart);
    }
  }

  parts.push(timestampForFilename());
  return `${parts.filter(Boolean).join("_")}.${extension}`;
}

function setBusy(nextBusy) {
  state.busy = nextBusy;
  widget?.setBusy(nextBusy);
}

function updateMode(detection) {
  state.mode = detection.mode || null;
  state.modeConfidence = detection.confidence || null;
  state.modeReason = detection.reason || null;
  widget?.setBadge(state.mode, state.modeConfidence, state.modeReason);
  widget?.setActions(state.mode);
}

function updateModeWarning(detection) {
  const needsWarning =
    detection &&
    state.preferences.modeOverride === MODE_OVERRIDE.AUTO &&
    detection.confidence === CONFIDENCE.LOW;

  widget?.setModeWarning(needsWarning);
}

function refreshDiagnostics() {
  if (widget?.isDiagnosticsOpen()) {
    widget.setDiagnostics(buildDiagnosticsReport());
  }
}

function refreshProfile() {
  const adapter = activeAdapter();
  if (!adapter || !widget) {
    return;
  }

  widget.setProfile(
    adapter.getProfile(document, {
      modeOverride: state.preferences.modeOverride,
      url: location.href
    })
  );
}

function persistPreferencesFromUi() {
  if (!widget) {
    return;
  }

  state.preferences = {
    ...state.preferences,
    ...widget.getPreferences()
  };
  savePreferences(state.preferences);
  invalidateAnalysisCache();
  widget.updateFormatSpecificUi();
}

function handleModeOverrideChange() {
  persistPreferencesFromUi();
  invalidateAnalysisCache();

  const adapter = activeAdapter();
  const detection = adapter?.resolveDetection(document, {
    modeOverride: state.preferences.modeOverride,
    previous: previousForDetection()
  });

  if (detection) {
    state.detection = detection;
    updateMode(detection);
  }

  widget?.setStatus("");
  refreshDiagnostics();
}

function handleLanguageChange(language) {
  if (!setLanguage(language)) {
    return;
  }

  widget?.refreshLanguage();
  widget?.setActions(state.mode);
  widget?.updateFormatSpecificUi();
  widget?.setStatus("");
  refreshDiagnostics();
}

function handleViewChange(uiMode) {
  state.preferences = {
    ...state.preferences,
    uiMode: uiMode === UI_MODE.ADVANCED ? UI_MODE.ADVANCED : UI_MODE.SIMPLE
  };
  savePreferences(state.preferences);
}

function handlePanelToggle(open) {
  if (open) {
    refreshProfile();
  }
}

function extractDoc(overrides = {}) {
  const adapter = activeAdapter();
  if (!adapter) {
    throw new Error(t("error.chatContainer"));
  }

  const result = adapter.extract(document, {
    modeOverride: state.preferences.modeOverride,
    previous: previousForDetection(),
    url: location.href,
    title: document.title || "",
    extractor: `ailog-helper-extension/${extensionVersion()}`,
    ...overrides
  });

  state.parseNote = result.diagnostics.note || "";
  return result;
}

/** Parse validation path kept for compatibility with the test suite. */
function parseCurrentChat() {
  const adapter = activeAdapter();
  const chatArea = adapter?.getChatArea(document);
  if (!chatArea) {
    throw new Error(t("error.chatContainer"));
  }

  const result = adapter.parseChat(chatArea, {
    modeOverride: state.preferences.modeOverride,
    previous: previousForDetection(),
    hostKind: getHostKind(location.href),
    url: location.href
  });

  state.detection = result.detection;
  state.parseNote = result.note;
  return result.chat;
}

async function renderToDataUri(format, doc, options) {
  if (format === FORMAT.TXT) {
    return {
      mimeType: "text/plain;charset=utf-8",
      url: dataUriFromString("text/plain;charset=utf-8", renderTxt(doc, options))
    };
  }

  if (format === FORMAT.MD) {
    return {
      mimeType: "text/markdown;charset=utf-8",
      url: dataUriFromString("text/markdown;charset=utf-8", renderMarkdown(doc, options))
    };
  }

  if (format === FORMAT.HTML) {
    return {
      mimeType: "text/html;charset=utf-8",
      url: dataUriFromString("text/html;charset=utf-8", renderHtml(doc, options))
    };
  }

  return renderPdfDataUri(doc, options);
}

async function handleExportAction(rawActionId) {
  if (state.busy || !widget) {
    return;
  }

  const actionId =
    rawActionId === "auto-full"
      ? state.mode === MODE.BATTLE
        ? "battle-full"
        : "direct-full"
      : rawActionId;

  setBusy(true);
  widget.setStatus(t("status.preparing"));

  try {
    const { doc } = extractDoc();
    const settings = widget.getPreferences();
    state.preferences = {
      ...state.preferences,
      ...settings
    };
    savePreferences(state.preferences);
    invalidateAnalysisCache();
    widget.updateFormatSpecificUi();

    const format = settings.format;
    const fileTitle =
      doc.conversation.mode === "side_by_side" ? t("title.battle") : t("title.direct");
    const filename = buildFilename(doc, actionId, format);
    const fileData = await renderToDataUri(format, doc, {
      ...settings,
      action: actionId,
      title: fileTitle,
      filename
    });

    widget.setStatus(t("status.creating"));
    const response = await runtimeMessage({
      type: "AILOG_DOWNLOAD",
      filename,
      mimeType: fileData.mimeType,
      url: fileData.url,
      saveAs: settings.saveAs
    });

    if (!response?.ok) {
      throw new Error(t("error.download"));
    }

    const savedMessage = t("status.saved", { filename });
    widget.setStatus(state.parseNote ? `${savedMessage} - ${state.parseNote}` : savedMessage);
    if (widget.isPanelOpen()) {
      refreshProfile();
    }
  } catch (error) {
    widget.setStatus(error instanceof Error ? error.message : String(error), "error");
  } finally {
    setBusy(false);
  }
}

async function handleInbox() {
  if (state.busy || !widget) {
    return;
  }

  setBusy(true);
  widget.setStatus(t("status.preparing"));

  try {
    const { doc } = extractDoc();
    const json = renderJson(doc);
    const filename = `${INBOX_DIR}${doc.id}.ailog.json`;

    widget.setStatus(t("status.creating"));
    const response = await runtimeMessage({
      type: "AILOG_DOWNLOAD",
      filename,
      mimeType: "application/json;charset=utf-8",
      url: dataUriFromString("application/json;charset=utf-8", json),
      saveAs: false
    });

    if (!response?.ok) {
      throw new Error(t("error.download"));
    }

    widget.setStatus(t("status.inboxSaved", { filename: `${doc.id}.ailog.json` }));
  } catch (error) {
    widget.setStatus(error instanceof Error ? error.message : String(error), "error");
  } finally {
    setBusy(false);
  }
}

function buildDiagnosticsReport() {
  const adapter = activeAdapter();
  const chatArea = adapter?.getChatArea(document) || null;
  const detection =
    state.detection ||
    adapter?.resolveDetection(document, {
      modeOverride: state.preferences.modeOverride,
      previous: previousForDetection()
    }) ||
    null;
  const analysis = detection?.analysis || null;
  let version = "unknown";

  try {
    version = chrome.runtime?.getManifest?.()?.version || "unknown";
  } catch (error) {
    version = "unknown";
  }

  const lines = [
    "AiLogHelper Extension - diagnostics",
    `time: ${new Date().toISOString()}`,
    `url: ${location.href}`,
    `host: ${location.hostname} (${getHostKind(location.href)})`,
    `version: ${version}`,
    "",
    `detected mode: ${detection?.mode || "unknown"}`,
    `confidence: ${detection?.confidence || "-"}`,
    `reason: ${detection?.reason || "-"}`,
    `mode override: ${state.preferences?.modeOverride || MODE_OVERRIDE.AUTO}`,
    "",
    `chat area (${SELECTORS.chatArea}): ${chatArea ? "found" : "NOT FOUND"}`,
    `timeline root: ${analysis?.timelineFound ? "found" : "not found"}`,
    `timeline items: ${analysis?.itemCount ?? 0}`,
    `  user messages: ${analysis?.userCount ?? 0}`,
    `  plain answers: ${analysis?.plainAssistantCount ?? 0}`,
    `carousels: ${analysis?.carousels?.length ?? 0}`,
    `slide layout: ${analysis?.slideLayout || "unknown"}`
  ];

  (analysis?.carousels || []).forEach((carousel, index) => {
    lines.push(
      `  carousel #${index + 1}: slides=${carousel.slideCount}, named=${carousel.namedSlideCount}, uniqueNames=${carousel.uniqueNameCount}, concreteNames=${carousel.concreteNameCount}`
    );
    carousel.slides.forEach((slide, slideIndex) => {
      lines.push(
        `    slide ${slideIndex + 1}: model="${slide.modelName || "-"}" (${slide.modelSource}), prose=${slide.proseCount}`
      );
    });
  });

  lines.push("", "signals:");
  const signals = detection?.signals || [];
  if (signals.length) {
    signals.forEach((signal) => lines.push(`  - ${signal}`));
  } else {
    lines.push("  (none)");
  }

  return lines.join("\n");
}

async function copyDiagnosticsReport() {
  const report = buildDiagnosticsReport();

  try {
    await copyText(report);
    widget?.setStatus(t("status.diagnosticsCopied"));
    return;
  } catch (error) {
    // The async clipboard API is blocked on some arena.ai pages.
  }

  const area = document.createElement("textarea");
  area.value = report;
  area.setAttribute("readonly", "readonly");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch (error) {
    copied = false;
  }

  area.remove();
  widget?.setStatus(
    copied ? t("status.diagnosticsCopied") : t("error.diagnosticsCopy"),
    copied ? "info" : "error"
  );
}

function createWidgetCallbacks() {
  return {
    onPrefsChange: persistPreferencesFromUi,
    onModeOverrideChange: handleModeOverrideChange,
    onExport: handleExportAction,
    onInbox: handleInbox,
    onLanguageChange: handleLanguageChange,
    onViewChange: handleViewChange,
    onPanelToggle: handlePanelToggle,
    onDiagnosticsToggle: (open) => {
      if (open) {
        widget.setDiagnostics(buildDiagnosticsReport());
      }
    },
    onDiagnosticsCopy: copyDiagnosticsReport
  };
}

function render() {
  const adapter = activeAdapter();
  if (!adapter || !widget) {
    return false;
  }

  const context = adapter.getUIContext(document, {
    modeOverride: state.preferences.modeOverride,
    previous: previousForDetection()
  });

  if (!context) {
    return false;
  }

  const detection = context.detection;
  const mode = detection.mode;
  if (!mode) {
    return false;
  }

  if (!widget.mount(context.anchor)) {
    return false;
  }

  state.root = widget.getRoot();
  state.detection = detection;

  if (state.mode !== mode || state.modeConfidence !== detection.confidence) {
    updateMode(detection);
  }

  updateModeWarning(detection);
  refreshDiagnostics();

  return true;
}

function startObserver() {
  const observer = new MutationObserver(() => {
    render();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
}

// Exposed for the diagnostics panel and for the jsdom test suite in tests/.
window.__arenaExporterInternals = {
  MODE,
  MODE_OVERRIDE,
  CONFIDENCE,
  SELECTORS,
  I18N,
  state,
  t,
  detectChatMode: (chatArea) =>
    detectChatMode(chatArea, { modeOverride: state.preferences.modeOverride || MODE_OVERRIDE.AUTO }),
  detectMode: (chatArea) =>
    detectMode(chatArea, { modeOverride: state.preferences.modeOverride || MODE_OVERRIDE.AUTO }),
  resolveMode,
  analyzeChatStructure,
  readModeLabelEvidence,
  getCachedEvidence,
  parseCurrentChat,
  extractDoc,
  render,
  buildDiagnosticsReport,
  buildTranscript: (doc, actionId, naming) => buildEntries(doc, { action: actionId, naming }),
  renderTxt,
  renderMarkdown,
  renderHtml,
  renderJson,
  renderJsonl,
  renderCsv,
  getTimelineItems,
  invalidateAnalysisCache,
  adapter: arenaAdapter,
  schema: {
    SCHEMA_ID,
    buildAiLog,
    validateAiLog,
    sha256Hex,
    computeContentHash,
    makeConversationId
  }
};

Promise.all([
  runtimeMessage({ type: "AILOG_PING" }).catch(() => ({ ok: false })),
  loadPreferences()
])
  .then(([, preferences]) => {
    state.preferences = { ...DEFAULT_PREFERENCES, ...preferences };
    widget.setPreferences(state.preferences);
    widget.setViewMode(state.preferences.uiMode || UI_MODE.SIMPLE);
  })
  .finally(() => {
    render();
    startObserver();
  });
