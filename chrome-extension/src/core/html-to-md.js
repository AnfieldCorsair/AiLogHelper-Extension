"use strict";

// HTML -> Markdown / plain text conversion on top of the locally bundled
// Turndown service (lib/turndown.js, loaded before the content bundle).
// No CDN, no network: the library is a local file in the package.

let turndownService = null;

export function getTurndown() {
  if (!turndownService) {
    const TurndownCtor = globalThis.TurndownService;
    if (typeof TurndownCtor !== "function") {
      throw new Error("TurndownService is not available");
    }

    turndownService = new TurndownCtor();
  }

  return turndownService;
}

/** Sanitized DOM node -> Markdown string. */
export function htmlToMarkdown(node) {
  return getTurndown().turndown(node);
}

/** Sanitized DOM node -> plain text string. */
export function htmlToPlainText(node) {
  return getTurndown().plainText(node);
}

/** Test hook: drop the cached service (e.g. when the stub changes). */
export function resetTurndown() {
  turndownService = null;
}
