/*
 * gemini.google.com selectors.
 *
 * Gemini currently ships two frontends (Angular and a React rewrite), so most
 * cascades cover both. Source: open-source Gemini exporters and userscripts
 * (DOM facts only). NONE of them is confirmed by an HTML snapshot yet: check on
 * the live site, and use "Диагностика" to see which level matched.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});
  ns.selectors = ns.selectors || {};

  const cascade = (primary, fallback = null, lastResort = null) => Object.freeze({ primary, fallback, lastResort });

  ns.selectors.gemini = Object.freeze({
    "turn.user": cascade(
      'user-query, section[data-test-id="user-query"]',
      '.user-query-container, [data-message-author-role="user"]',
      '.user-query-bubble-with-background, [data-testid="user-prompt-bubble"]'
    ),
    "turn.model": cascade(
      'model-response, section[data-test-id="model-response"]',
      'response-container, .response-container, .presented-response-container, [data-message-author-role="model"], [data-message-author-role="assistant"]',
      '[aria-label="Gemini response"], message-content'
    ),
    "user.text": cascade('.query-text, [data-testid="user-prompt-content"]', "user-query-content, .user-query-bubble-with-background"),
    "user.files": cascade('[data-test-id="uploaded-file"], .new-file-preview-file'),
    "file.name": cascade(".new-file-name, .file-name", '[data-test-id="file-name"]'),
    "model.body": cascade("message-content", ".markdown-main-panel, .markdown, .model-response-text"),
    "model.thoughts": cascade("model-thoughts", '[data-test-id="model-thoughts"], .thoughts-container', '[data-test-id="thoughts-content"]'),
    "thoughts.body": cascade('[data-test-id="thoughts-content"]', '.thoughts-content, [class*="thoughts-content-expanded"]', "message-content"),
    "thoughts.toggle": cascade('[data-test-id="thoughts-header-button"]', ".thoughts-header button, button.thoughts-header-button", "button"),
    "code.content": cascade('code[data-test-id="code-content"], [data-testid="code-content"]', 'code[role="text"], pre > code', "pre, code"),
    "code.language": cascade(".code-block-decoration > span", '.code-block-decoration, [role="region"][aria-label]', ":scope > div > span"),
    "chat.scroller": cascade(
      "#chat-history infinite-scroller, infinite-scroller.chat-history, [data-chat-scrollport]",
      "#chat-history, chat-window-content",
      "main"
    ),
    "chat.title": cascade('[data-test-id="conversation-title"]', ".conversation-title-text", ".conversation.selected .conversation-title"),
    "chat.mode": cascade('[data-test-id="bard-mode-menu-button"]', ".input-area-switch-label"),
    // Unverified guess: no public selector for response drafts was found.
    "chat.drafts": cascade('[data-test-id*="draft-selector"]', "draft-selector, .drafts-container"),
    "chat.generating": cascade('[data-test-id*="stop-button"]', 'button[aria-label*="Stop response" i]', 'model-response [aria-busy="true"]')
  });

  // Plain selector lists (no fallback levels).
  ns.selectors.geminiLists = Object.freeze({
    codeBlock: 'code-block, [data-testid="code-block"]',
    // Icon fonts put the icon's name ("content_copy") into textContent.
    icons: "mat-icon, .google-symbols, .material-icons, .material-symbols-outlined",
    thoughtsAll: 'model-thoughts, [data-test-id="model-thoughts"], .thoughts-container, [data-test-id="thoughts-content"]',
    hidden: ".cdk-visually-hidden, .visually-hidden, .screen-reader-only, [hidden]",
    answerChrome:
      "bard-avatar, .response-footer, message-actions, source-footnote, sources-carousel-inline, sources-carousel, sources-list, .source-inline-chip-container",
    userFiles: 'user-query-file-preview, .file-preview-container, [data-test-id="uploaded-file"], .new-file-preview-file',
    mathSource: "[data-math], [data-math-source]",
    mathRendered: ".math-block, .math-inline, .katex-display, .katex",
    mathDisplay: ".math-block, .math-display, .katex-display",
    canvas: "immersive-entry-chip",
    decorativeImage: "bard-avatar, mat-icon, .avatar, .favicon"
  });
})(globalThis);
