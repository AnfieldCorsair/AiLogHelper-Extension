"use strict";

// Clipboard helper for export actions. Uses the async clipboard API only;
// the DOM fallback (execCommand) lives in the UI layer, which is allowed to
// touch the document.

export async function copyText(text) {
  const clipboard = globalThis.navigator?.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    throw new Error("clipboard-unavailable");
  }

  await clipboard.writeText(String(text ?? ""));
}
