"use strict";

// Preference persistence (chrome.storage.local). The key is kept identical to
// ArenaAiLogs v1.2.0 so existing users keep their settings after the upgrade.
// New fields (uiMode) are additive defaults.

export const PREFS_KEY = "arenaExporterPreferencesV2";

/**
 * Inbox folder (relative to the user's Downloads directory) used by the
 * zero-config channel: the extension writes .ailog.json files there and the
 * desktop analyzer picks them up via QFileSystemWatcher.
 */
export const INBOX_DIR = "AiLogHelper/inbox/";

export const UI_MODE = {
  SIMPLE: "simple",
  ADVANCED: "advanced"
};

export const DEFAULT_PREFERENCES = {
  format: "txt",
  naming: "generic",
  includeSeparators: true,
  separatorStyle: "line",
  customSeparator: "---",
  saveAs: false,
  modeOverride: "auto",
  uiMode: UI_MODE.SIMPLE
};

function storageAvailable() {
  return Boolean(globalThis.chrome?.storage?.local);
}

export function loadPreferences() {
  return new Promise((resolve) => {
    if (!storageAvailable()) {
      resolve({ ...DEFAULT_PREFERENCES });
      return;
    }

    chrome.storage.local.get(PREFS_KEY, (result) => {
      const saved = result?.[PREFS_KEY] || {};
      resolve({
        ...DEFAULT_PREFERENCES,
        ...saved
      });
    });
  });
}

export function savePreferences(preferences) {
  if (!storageAvailable()) {
    return;
  }

  chrome.storage.local.set({
    [PREFS_KEY]: preferences
  });
}
