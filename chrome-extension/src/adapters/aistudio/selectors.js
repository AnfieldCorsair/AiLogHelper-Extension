/*
 * aistudio.google.com selectors.
 *
 * The dialog itself comes from the raw JSON file (see raw-json.js), so these
 * only answer "is a chat open?" and feed diagnostics.
 *
 * Source: open-source AI Studio tools and userscripts. None of them is
 * confirmed by an HTML snapshot yet: check on the live site.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});
  ns.selectors = ns.selectors || {};

  ns.selectors.aistudio = Object.freeze({
    "chat.turn": { primary: "ms-chat-turn", fallback: "[data-turn-role]", lastResort: null },
    "chat.session": { primary: "ms-chat-session", fallback: "ms-autoscroll-container", lastResort: "ms-prompt-box" },
    "chat.thought": { primary: "ms-thought-chunk", fallback: ".thought-activity-host", lastResort: "ms-agent-activity-steps" }
  });
})(globalThis);
