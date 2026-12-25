"use strict";

// Isolated Shadow DOM widget (AiLogHelper Extension).
//
// Two views:
//   - "Simple"  (default): profile line, format select, [Download] + [To Inbox];
//   - "Advanced": mode override, naming, separators, full action grid,
//     diagnostics — everything from ArenaAiLogs v1.2.0.
//
// The widget owns only DOM for the panel; parsing/exporting live outside.

import { getLanguage, t, PRIMARY_LANGUAGES, OTHER_LANGUAGES } from "../core/i18n.js";
import { UI_MODE } from "../core/storage.js";
import { FORMAT, NAMING, SEPARATOR } from "../exporters/shared.js";
import { STYLE_TEXT } from "./styles.js";

export const ROOT_ID = "arena-exporter-root";

const ACTIONS = {
  direct: [
    { id: "direct-full", labelKey: "action.directFull" },
    { id: "direct-user-only", labelKey: "action.directUserOnly" },
    { id: "direct-model-only", labelKey: "action.directModelOnly" }
  ],
  battle: [
    { id: "battle-full", labelKey: "action.battleFull" },
    { id: "battle-left-chat", labelKey: "action.battleLeftChat" },
    { id: "battle-right-chat", labelKey: "action.battleRightChat" },
    { id: "battle-user-only", labelKey: "action.battleUserOnly" },
    { id: "battle-left-only", labelKey: "action.battleLeftOnly" },
    { id: "battle-right-only", labelKey: "action.battleRightOnly" }
  ]
};

function badgeTextForMode(mode, confidence) {
  if (mode === "battle") {
    return confidence === "low" ? t("badge.battleUnsure") : t("badge.battle");
  }

  if (mode === "direct") {
    return confidence === "low" ? t("badge.directUnsure") : t("badge.direct");
  }

  return t("badge.detecting");
}

function h(tag, props = {}, children = []) {
  const node = document.createElement(tag);

  Object.entries(props).forEach(([key, value]) => {
    if (value === null || value === undefined) {
      return;
    }

    if (key === "class") {
      node.className = value;
    } else if (key === "text") {
      node.textContent = value;
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2), value);
    } else {
      node.setAttribute(key, String(value));
    }
  });

  children.flat().forEach((child) => {
    if (child) {
      node.append(child);
    }
  });

  return node;
}

function makeOption(value, labelKey, selected) {
  return `<option value="${value}" data-i18n-option="${labelKey}"${selected ? " selected" : ""}>${t(labelKey)}</option>`;
}

/**
 * @param {object} callbacks
 *   onPrefsChange, onModeOverrideChange, onExport(actionId), onInbox(),
 *   onLanguageChange(lang), onViewChange(uiMode), onDiagnosticsToggle(open),
 *   onDiagnosticsCopy()
 * @param {object} initialPreferences stored preferences
 */
export function createWidget(callbacks = {}, initialPreferences = {}) {
  const state = {
    root: null,
    shadow: null,
    badge: null,
    actionGrid: null,
    status: null,
    toggleButton: null,
    viewButton: null,
    languageToggle: null,
    otherLanguageSelect: null,
    profile: null,
    modeWarning: null,
    diagnostics: null,
    diagnosticsToggle: null,
    diagnosticsOpen: false,
    warningVisible: false,
    busy: false,
    viewMode: initialPreferences.uiMode === UI_MODE.ADVANCED ? UI_MODE.ADVANCED : UI_MODE.SIMPLE,
    lastBadge: { mode: null, confidence: null, reason: null },
    currentMode: null,
    preferences: { ...initialPreferences }
  };

  function query(name) {
    return state.shadow?.querySelector(`[name="${name}"]`) || null;
  }

  function getSelectedFormat() {
    return query("arena-exporter-format")?.value || FORMAT.TXT;
  }

  function getSelectedNaming() {
    return query("arena-exporter-naming")?.value || NAMING.GENERIC;
  }

  function getSelectedSeparatorStyle() {
    return query("arena-exporter-separator")?.value || SEPARATOR.LINE;
  }

  function getSelectedModeOverride() {
    const value = query("arena-exporter-mode")?.value;
    return value === "direct" || value === "battle" ? value : "auto";
  }

  function getPreferences() {
    return {
      format: getSelectedFormat(),
      naming: getSelectedNaming(),
      includeSeparators: Boolean(query("arena-exporter-include-separators")?.checked),
      separatorStyle: getSelectedSeparatorStyle(),
      customSeparator: query("arena-exporter-custom-separator")?.value || "",
      saveAs: Boolean(query("arena-exporter-save-as")?.checked),
      modeOverride: getSelectedModeOverride()
    };
  }

  function setBusy(nextBusy) {
    state.busy = nextBusy;

    state.shadow?.querySelectorAll(".arena-exporter-action").forEach((button) => {
      button.disabled = nextBusy;
    });

    [
      "arena-exporter-format",
      "arena-exporter-naming",
      "arena-exporter-separator",
      "arena-exporter-custom-separator",
      "arena-exporter-include-separators",
      "arena-exporter-save-as",
      "arena-exporter-mode"
    ].forEach((name) => {
      const control = query(name);
      if (control) {
        control.disabled = nextBusy;
      }
    });

    if (state.otherLanguageSelect) {
      state.otherLanguageSelect.disabled = nextBusy;
    }

    state.shadow?.querySelectorAll(".arena-exporter-lang-button").forEach((button) => {
      button.disabled = nextBusy;
    });

    if (state.toggleButton) {
      state.toggleButton.disabled = nextBusy;
    }

    if (state.viewButton) {
      state.viewButton.disabled = nextBusy;
    }
  }

  function setStatus(message, tone) {
    if (!state.status) {
      return;
    }

    state.status.textContent = message;
    state.status.dataset.tone = tone || "info";
  }

  function updateFormatSpecificUi() {
    if (!state.shadow) {
      return;
    }

    const format = getSelectedFormat();
    const separatorStyle = getSelectedSeparatorStyle();
    const includeSeparators = Boolean(query("arena-exporter-include-separators")?.checked);
    const hidesTextSpacing = format === FORMAT.HTML;

    state.shadow.querySelectorAll('[data-setting-group="spacing"]').forEach((node) => {
      node.hidden = hidesTextSpacing;
    });

    const customSeparatorFieldset = state.shadow.querySelector('[data-setting-group="custom-spacing"]');
    if (customSeparatorFieldset) {
      customSeparatorFieldset.hidden = hidesTextSpacing || !includeSeparators || separatorStyle !== SEPARATOR.CUSTOM;
    }
  }

  function setBadge(mode, confidence, reason) {
    state.lastBadge = { mode, confidence, reason };
    if (!state.badge) {
      return;
    }

    state.badge.textContent = badgeTextForMode(mode, confidence);
    state.badge.dataset.confidence = confidence || "low";
    state.badge.title = t("badge.hint", {
      reason: reason || "-",
      confidence: confidence || "-"
    });
  }

  function createActionButton(action) {
    const button = h("button", {
      type: "button",
      class: "arena-exporter-action",
      dataset: { exportAction: action.id },
      text: t(action.labelKey)
    });
    button.addEventListener("click", () => {
      callbacks.onExport?.(action.id);
    });
    return button;
  }

  function setActions(mode) {
    state.currentMode = mode || null;
    if (!state.actionGrid) {
      return;
    }

    state.actionGrid.replaceChildren();
    (ACTIONS[mode] || []).forEach((action) => {
      state.actionGrid.appendChild(createActionButton(action));
    });
  }

  function setProfile(text) {
    if (!state.profile) {
      return;
    }

    state.profile.textContent = text || "";
    state.profile.hidden = !text;
  }

  function setModeWarning(visible) {
    state.warningVisible = Boolean(visible);
    if (!state.modeWarning) {
      return;
    }

    state.modeWarning.hidden = !state.warningVisible;
    state.modeWarning.textContent = state.warningVisible ? t("status.modeUncertain") : "";
  }

  function setDiagnostics(text) {
    if (!state.diagnostics) {
      return;
    }

    if (typeof text === "string") {
      state.diagnostics.textContent = text;
    }
  }

  function isDiagnosticsOpen() {
    return state.diagnosticsOpen;
  }

  function toggleDiagnostics(forceOpen) {
    if (!state.diagnostics) {
      return state.diagnosticsOpen;
    }

    const nextOpen = typeof forceOpen === "boolean" ? forceOpen : !state.diagnosticsOpen;
    state.diagnosticsOpen = nextOpen;
    state.diagnostics.hidden = !nextOpen;
    if (state.diagnosticsToggle) {
      state.diagnosticsToggle.setAttribute("aria-expanded", String(nextOpen));
      state.diagnosticsToggle.textContent = t(nextOpen ? "button.diagnosticsHide" : "button.diagnostics");
    }

    callbacks.onDiagnosticsToggle?.(nextOpen);
    return nextOpen;
  }

  function togglePanel(forceOpen) {
    if (!state.root) {
      return;
    }

    const isOpen = state.root.dataset.open === "true";
    const nextState = typeof forceOpen === "boolean" ? forceOpen : !isOpen;
    state.root.dataset.open = String(nextState);

    if (state.toggleButton) {
      state.toggleButton.textContent = t(nextState ? "button.close" : "button.open");
    }

    callbacks.onPanelToggle?.(nextState);
  }

  function isPanelOpen() {
    return state.root?.dataset.open === "true";
  }

  function setViewMode(mode, options = {}) {
    const nextMode = mode === UI_MODE.ADVANCED ? UI_MODE.ADVANCED : UI_MODE.SIMPLE;
    state.viewMode = nextMode;

    if (state.root) {
      state.root.dataset.uimode = nextMode;
    }

    if (state.viewButton) {
      state.viewButton.textContent = t(nextMode === UI_MODE.SIMPLE ? "view.advanced" : "view.simple");
      state.viewButton.setAttribute(
        "aria-label",
        t(nextMode === UI_MODE.SIMPLE ? "view.advanced" : "view.simple")
      );
    }

    if (options.persist) {
      callbacks.onViewChange?.(nextMode);
    }
  }

  function getViewMode() {
    return state.viewMode;
  }

  function refreshLanguage() {
    if (!state.shadow) {
      return;
    }

    state.shadow.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });

    state.shadow.querySelectorAll("[data-i18n-option]").forEach((node) => {
      node.textContent = t(node.dataset.i18nOption);
    });

    state.shadow.querySelectorAll(".arena-exporter-lang-button").forEach((button) => {
      const isActive = button.dataset.lang === getLanguage();
      button.setAttribute("aria-pressed", String(isActive));
    });

    if (state.diagnosticsToggle) {
      state.diagnosticsToggle.textContent = t(state.diagnosticsOpen ? "button.diagnosticsHide" : "button.diagnostics");
    }

    if (state.otherLanguageSelect) {
      const isOtherLanguage = OTHER_LANGUAGES.some((item) => item.id === getLanguage());
      state.otherLanguageSelect.value = isOtherLanguage ? getLanguage() : "";
      state.otherLanguageSelect.setAttribute("aria-label", t("language.other"));
      if (state.otherLanguageSelect.options[0]) {
        state.otherLanguageSelect.options[0].textContent = t("language.other");
      }
    }

    setBadge(state.lastBadge.mode, state.lastBadge.confidence, state.lastBadge.reason);
    setModeWarning(state.warningVisible);

    if (state.toggleButton) {
      const isOpen = state.root?.dataset.open === "true";
      state.toggleButton.textContent = t(isOpen ? "button.close" : "button.open");
    }

    setViewMode(state.viewMode);
  }

  function setPreferences(preferences) {
    state.preferences = { ...state.preferences, ...preferences };

    const formatSelect = query("arena-exporter-format");
    if (formatSelect) {
      formatSelect.value = state.preferences.format;
    }

    const namingSelect = query("arena-exporter-naming");
    if (namingSelect) {
      namingSelect.value = state.preferences.naming;
    }

    const separatorSelect = query("arena-exporter-separator");
    if (separatorSelect) {
      separatorSelect.value = state.preferences.separatorStyle;
    }

    const includeSeparators = query("arena-exporter-include-separators");
    if (includeSeparators) {
      includeSeparators.checked = Boolean(state.preferences.includeSeparators);
    }

    const customSeparator = query("arena-exporter-custom-separator");
    if (customSeparator) {
      customSeparator.value = state.preferences.customSeparator || "";
    }

    const saveAs = query("arena-exporter-save-as");
    if (saveAs) {
      saveAs.checked = Boolean(state.preferences.saveAs);
    }

    const modeSelect = query("arena-exporter-mode");
    if (modeSelect) {
      modeSelect.value = state.preferences.modeOverride || "auto";
    }

    updateFormatSpecificUi();
  }

  function build() {
    if (state.root) {
      return state.root;
    }

    const root = document.createElement("section");
    root.id = ROOT_ID;
    root.dataset.open = "false";
    root.dataset.uimode = state.viewMode;

    const shadow = root.attachShadow({ mode: "open" });
    state.shadow = shadow;

    const style = document.createElement("style");
    style.textContent = STYLE_TEXT;
    shadow.append(style);

    // --- topbar -------------------------------------------------------------
    const titleText = h("span", { "data-i18n": "title.ui", text: t("title.ui") });
    const badge = h("span", { class: "arena-exporter-badge", text: t("badge.detecting") });
    const title = h("div", { class: "arena-exporter-title" }, [titleText, badge]);

    const languageToggle = h("div", {
      class: "arena-exporter-lang-toggle",
      "aria-label": "Language"
    });
    PRIMARY_LANGUAGES.forEach((item) => {
      const languageButton = h("button", {
        type: "button",
        class: "arena-exporter-lang-button",
        dataset: { lang: item.id },
        text: item.label,
        "aria-pressed": String(item.id === getLanguage())
      });
      languageButton.addEventListener("click", () => {
        callbacks.onLanguageChange?.(item.id);
      });
      languageToggle.appendChild(languageButton);
    });

    const otherLanguageSelect = document.createElement("select");
    otherLanguageSelect.className = "arena-exporter-lang-select";
    otherLanguageSelect.setAttribute("aria-label", t("language.other"));
    otherLanguageSelect.innerHTML = [
      `<option value="">${t("language.other")}</option>`,
      ...OTHER_LANGUAGES.map((item) => {
        return `<option value="${item.id}"${item.id === getLanguage() ? " selected" : ""}>${item.label}</option>`;
      })
    ].join("");
    otherLanguageSelect.addEventListener("change", () => {
      if (otherLanguageSelect.value) {
        callbacks.onLanguageChange?.(otherLanguageSelect.value);
      }
    });
    languageToggle.appendChild(otherLanguageSelect);

    const viewButton = h("button", {
      type: "button",
      class: "arena-exporter-view-toggle",
      text: t(state.viewMode === UI_MODE.SIMPLE ? "view.advanced" : "view.simple")
    });
    viewButton.addEventListener("click", () => {
      setViewMode(
        state.viewMode === UI_MODE.SIMPLE ? UI_MODE.ADVANCED : UI_MODE.SIMPLE,
        { persist: true }
      );
    });

    const toggle = h("button", {
      type: "button",
      class: "arena-exporter-toggle",
      text: t("button.open")
    });
    toggle.addEventListener("click", () => togglePanel());

    const controls = h("div", { class: "arena-exporter-top-controls" }, [
      languageToggle,
      viewButton,
      toggle
    ]);
    const topbar = h("div", { class: "arena-exporter-topbar" }, [title, controls]);

    // --- panel --------------------------------------------------------------
    const panel = h("div", { class: "arena-exporter-panel" });

    const profile = h("p", {
      class: "arena-exporter-profile",
      "data-view": "simple",
      hidden: "",
      text: ""
    });

    const grid = h("div", { class: "arena-exporter-grid" });

    const formatFieldset = h("fieldset", { class: "arena-exporter-fieldset" });
    const formatLabel = h("label", {
      class: "arena-exporter-label",
      "data-i18n": "field.format",
      text: t("field.format"),
      for: "arena-exporter-format"
    });
    const formatSelect = document.createElement("select");
    formatSelect.id = "arena-exporter-format";
    formatSelect.name = "arena-exporter-format";
    formatSelect.className = "arena-exporter-select";
    formatSelect.innerHTML = [
      `<option value="txt"${state.preferences.format === FORMAT.TXT ? " selected" : ""}>TXT</option>`,
      `<option value="md"${state.preferences.format === FORMAT.MD ? " selected" : ""}>Markdown</option>`,
      `<option value="html"${state.preferences.format === FORMAT.HTML ? " selected" : ""}>HTML</option>`,
      `<option value="pdf"${state.preferences.format === FORMAT.PDF ? " selected" : ""}>PDF</option>`
    ].join("");
    formatSelect.addEventListener("change", () => callbacks.onPrefsChange?.());
    formatFieldset.append(formatLabel, formatSelect);

    const modeFieldset = h("fieldset", {
      class: "arena-exporter-fieldset",
      "data-view": "advanced"
    });
    const modeLabel = h("label", {
      class: "arena-exporter-label",
      "data-i18n": "field.mode",
      text: t("field.mode"),
      for: "arena-exporter-mode"
    });
    const modeSelect = document.createElement("select");
    modeSelect.id = "arena-exporter-mode";
    modeSelect.name = "arena-exporter-mode";
    modeSelect.className = "arena-exporter-select";
    modeSelect.innerHTML = [
      makeOption("auto", "mode.auto", state.preferences.modeOverride === "auto"),
      makeOption("direct", "mode.direct", state.preferences.modeOverride === "direct"),
      makeOption("battle", "mode.battle", state.preferences.modeOverride === "battle")
    ].join("");
    modeSelect.addEventListener("change", () => callbacks.onModeOverrideChange?.());
    modeFieldset.append(modeLabel, modeSelect);

    const namingFieldset = h("fieldset", {
      class: "arena-exporter-fieldset",
      "data-view": "advanced"
    });
    const namingLabel = h("label", {
      class: "arena-exporter-label",
      "data-i18n": "field.naming",
      text: t("field.naming"),
      for: "arena-exporter-naming"
    });
    const namingSelect = document.createElement("select");
    namingSelect.id = "arena-exporter-naming";
    namingSelect.name = "arena-exporter-naming";
    namingSelect.className = "arena-exporter-select";
    namingSelect.innerHTML = [
      makeOption("numbered", "naming.numbered", state.preferences.naming === NAMING.NUMBERED),
      makeOption("side", "naming.side", state.preferences.naming === NAMING.SIDE),
      makeOption("generic", "naming.generic", state.preferences.naming === NAMING.GENERIC),
      makeOption("header", "naming.header", state.preferences.naming === NAMING.HEADER),
      makeOption("per-message", "naming.perMessage", state.preferences.naming === NAMING.PER_MESSAGE)
    ].join("");
    namingSelect.addEventListener("change", () => callbacks.onPrefsChange?.());
    namingFieldset.append(namingLabel, namingSelect);

    const separatorFieldset = h("fieldset", {
      class: "arena-exporter-fieldset",
      "data-view": "advanced",
      dataset: { settingGroup: "spacing" }
    });
    const separatorLabel = h("label", {
      class: "arena-exporter-label",
      "data-i18n": "field.separator",
      text: t("field.separator"),
      for: "arena-exporter-separator"
    });
    const separatorRow = h("div", { class: "arena-exporter-inline-row" });
    const includeSeparators = h("input", {
      type: "checkbox",
      id: "arena-exporter-include-separators",
      name: "arena-exporter-include-separators"
    });
    includeSeparators.checked = Boolean(state.preferences.includeSeparators);
    includeSeparators.addEventListener("change", () => callbacks.onPrefsChange?.());
    const includeSeparatorsLabel = h("label", {
      class: "arena-exporter-mini-checkbox",
      for: "arena-exporter-include-separators"
    });
    const includeSeparatorsText = h("span", {
      "data-i18n": "field.useSeparator",
      text: t("field.useSeparator")
    });
    includeSeparatorsLabel.append(includeSeparators, includeSeparatorsText);
    const separatorSelect = document.createElement("select");
    separatorSelect.id = "arena-exporter-separator";
    separatorSelect.name = "arena-exporter-separator";
    separatorSelect.className = "arena-exporter-select";
    separatorSelect.innerHTML = [
      makeOption("blank", "separator.blank", state.preferences.separatorStyle === SEPARATOR.BLANK),
      makeOption("line", "separator.line", state.preferences.separatorStyle === SEPARATOR.LINE),
      makeOption("wide", "separator.wide", state.preferences.separatorStyle === SEPARATOR.WIDE),
      makeOption("custom", "separator.custom", state.preferences.separatorStyle === SEPARATOR.CUSTOM)
    ].join("");
    separatorSelect.addEventListener("change", () => callbacks.onPrefsChange?.());
    separatorRow.append(includeSeparatorsLabel, separatorSelect);
    separatorFieldset.append(separatorLabel, separatorRow);

    const customSeparatorFieldset = h("fieldset", {
      class: "arena-exporter-fieldset",
      "data-view": "advanced",
      dataset: { settingGroup: "custom-spacing" }
    });
    const customSeparatorLabel = h("label", {
      class: "arena-exporter-label",
      "data-i18n": "field.customSeparator",
      text: t("field.customSeparator"),
      for: "arena-exporter-custom-separator"
    });
    const customSeparatorInput = h("input", {
      id: "arena-exporter-custom-separator",
      name: "arena-exporter-custom-separator",
      class: "arena-exporter-input",
      type: "text"
    });
    customSeparatorInput.value = state.preferences.customSeparator || "";
    customSeparatorInput.addEventListener("input", () => callbacks.onPrefsChange?.());
    customSeparatorFieldset.append(customSeparatorLabel, customSeparatorInput);

    const saveAsFieldset = h("fieldset", {
      class: "arena-exporter-fieldset arena-exporter-checkbox-fieldset",
      "data-view": "advanced"
    });
    const saveAsInput = h("input", {
      type: "checkbox",
      id: "arena-exporter-save-as",
      name: "arena-exporter-save-as"
    });
    saveAsInput.checked = Boolean(state.preferences.saveAs);
    saveAsInput.addEventListener("change", () => callbacks.onPrefsChange?.());
    const saveAsLabel = h("label", {
      class: "arena-exporter-checkbox-label",
      "data-i18n": "field.saveAs",
      text: t("field.saveAs"),
      for: "arena-exporter-save-as"
    });
    saveAsFieldset.append(saveAsInput, saveAsLabel);

    grid.append(
      formatFieldset,
      modeFieldset,
      namingFieldset,
      separatorFieldset,
      customSeparatorFieldset,
      saveAsFieldset
    );

    // Simple view: one primary download action.
    const simpleActions = h("div", {
      class: "arena-exporter-simple-actions",
      "data-view": "simple"
    });
    const simpleDownload = h("button", {
      type: "button",
      class: "arena-exporter-action arena-exporter-primary",
      dataset: { exportAction: "auto-full" },
      text: t("action.download")
    });
    simpleDownload.addEventListener("click", () => {
      callbacks.onExport?.("auto-full");
    });
    simpleActions.append(simpleDownload);

    // Advanced view: the full legacy action grid.
    const actionGrid = h("div", {
      class: "arena-exporter-actions",
      "data-view": "advanced"
    });

    const inboxRow = h("div", { class: "arena-exporter-inbox-row" });
    const inboxButton = h("button", {
      type: "button",
      class: "arena-exporter-action arena-exporter-inbox",
      dataset: { exportAction: "inbox" },
      text: t("action.inbox")
    });
    inboxButton.addEventListener("click", () => {
      callbacks.onInbox?.();
    });
    inboxRow.append(inboxButton);

    const hint = h("p", {
      class: "arena-exporter-hint",
      "data-view": "advanced",
      "data-i18n": "hint",
      text: t("hint")
    });

    const status = h("div", {
      class: "arena-exporter-status",
      dataset: { tone: "info" }
    });

    const modeWarning = h("p", {
      class: "arena-exporter-mode-warning",
      "data-view": "advanced",
      hidden: ""
    });

    const diagnosticsBar = h("div", {
      class: "arena-exporter-diagnostics-bar",
      "data-view": "advanced"
    });
    const diagnosticsToggle = h("button", {
      type: "button",
      class: "arena-exporter-link-button",
      "data-i18n": "button.diagnostics",
      text: t("button.diagnostics"),
      "aria-expanded": "false"
    });
    diagnosticsToggle.addEventListener("click", () => toggleDiagnostics());
    const diagnosticsCopy = h("button", {
      type: "button",
      class: "arena-exporter-link-button",
      "data-i18n": "button.diagnosticsCopy",
      text: t("button.diagnosticsCopy")
    });
    diagnosticsCopy.addEventListener("click", () => {
      callbacks.onDiagnosticsCopy?.();
    });
    diagnosticsBar.append(diagnosticsToggle, diagnosticsCopy);

    const diagnostics = h("pre", {
      class: "arena-exporter-diagnostics",
      "data-view": "advanced",
      hidden: ""
    });

    panel.append(
      profile,
      grid,
      simpleActions,
      actionGrid,
      inboxRow,
      modeWarning,
      hint,
      status,
      diagnosticsBar,
      diagnostics
    );

    const shell = h("div", { class: "arena-exporter-shell" }, [topbar, panel]);
    shadow.appendChild(shell);

    document.addEventListener("click", (event) => {
      if (!state.root) {
        return;
      }

      if (state.root.contains(event.target)) {
        return;
      }

      togglePanel(false);
    });

    state.root = root;
    state.badge = badge;
    state.actionGrid = actionGrid;
    state.status = status;
    state.modeWarning = modeWarning;
    state.diagnostics = diagnostics;
    state.diagnosticsToggle = diagnosticsToggle;
    state.toggleButton = toggle;
    state.viewButton = viewButton;
    state.languageToggle = languageToggle;
    state.otherLanguageSelect = otherLanguageSelect;
    state.profile = profile;
    state.simpleDownload = simpleDownload;
    state.inboxButton = inboxButton;

    updateFormatSpecificUi();
    return root;
  }

  function mount(anchor) {
    const root = build();
    const parent = anchor.parentNode;
    if (!parent) {
      return false;
    }

    const nextSibling = anchor.nextSibling;
    const alreadyMountedCorrectly = root.parentNode === parent && root.previousSibling === anchor;
    if (alreadyMountedCorrectly) {
      return true;
    }

    parent.insertBefore(root, nextSibling);
    return true;
  }

  return {
    mount,
    build,
    getPreferences,
    setPreferences,
    setBusy,
    setStatus,
    updateFormatSpecificUi,
    refreshLanguage,
    setBadge,
    setActions,
    setProfile,
    setModeWarning,
    setDiagnostics,
    isDiagnosticsOpen,
    toggleDiagnostics,
    togglePanel,
    isPanelOpen,
    setViewMode,
    getViewMode,
    getRoot: () => state.root
  };
}
