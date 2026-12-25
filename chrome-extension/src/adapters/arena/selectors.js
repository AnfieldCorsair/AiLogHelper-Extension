"use strict";

// Arena/LMSYS DOM selectors and the tiny selector-layer readers shared by the
// mode detector and the parser. Nothing outside this file knows these rules.

import {
  cleanModelName,
  isVisibleFormField,
  normalizeBreaks
} from "../../core/dom-utils.js";

export const SELECTORS = {
  chatArea: "#chat-area",
  carousel: '[aria-roledescription="carousel"]',
  slide: '[aria-roledescription="slide"]',
  composerInput: 'textarea[name="message"]',
  composerToolbar: "div.flex.justify-between.gap-4",
  prose: ".prose",
  hiddenMessageTitle: 'h2.hidden, h2[class*="hidden"]',
  directUserBubble: ".bg-surface-raised",
  battleModelName: "span.font-mono.text-xs.font-medium span.truncate",
  directModelNameButton: "button.font-mono span.truncate"
};

// Chat mode is written in the mode selector of the Arena UI. The label is the
// most reliable signal we have, so it wins over every structural heuristic.
export const MODE_LABEL_PATTERNS = {
  battle: /(?:side\s*[-\u2010-\u2015]?\s*by\s*[-\u2010-\u2015]?\s*side|sidebyside|battle|head[\s-]*to[\s-]*head|compare|comparison|versus|\bvs\b|сравн|баттл|бок\s*о\s*бок)/i,
  direct: /(?:direct|single[\s-]*(?:chat|model)|one[\s-]*on[\s-]*one|directo|одиночн|прямой\s*чат)/i
};

export const MODE_LABEL_SCOPE_SELECTOR = [
  '[role="combobox"]',
  '[aria-haspopup="listbox"]',
  '[aria-haspopup="menu"]',
  "select"
].join(", ");

// Names that Arena puts on anonymous / variant answers. They look "distinct"
// but they do not prove that two different models are compared.
export const GENERIC_MODEL_NAME_PATTERN =
  /^(?:model|response|answer|option|variant|assistant|модель|ответ|вариант)\s*[-#:]?\s*[a-z0-9]{1,2}$/i;

export const SIDE = {
  LEFT: "left",
  RIGHT: "right"
};

export const HOST_KIND = {
  ARENA: "arena",
  LMSYS: "lmsys",
  OTHER: "other"
};

export function getChatArea(doc) {
  return doc.querySelector(SELECTORS.chatArea);
}

export function getHostKind(url) {
  try {
    const parsed = url instanceof URL ? url : new URL(String(url));
    if (/arena\.ai$/i.test(parsed.hostname)) {
      return HOST_KIND.ARENA;
    }

    if (/chat\.lmsys\.org$/i.test(parsed.hostname)) {
      return HOST_KIND.LMSYS;
    }
  } catch (error) {
    // fall through to OTHER
  }

  return HOST_KIND.OTHER;
}

export function getTimelineRoot(chatArea) {
  return Array.from(chatArea.querySelectorAll("ol")).find((node) => {
    return Boolean(node.querySelector(SELECTORS.prose) || node.querySelector(SELECTORS.carousel));
  }) || null;
}

export function getTimelineItems(chatArea) {
  const root = getTimelineRoot(chatArea);
  if (!root) {
    return [];
  }

  const items = Array.from(root.children)
    .filter((node) => {
      return Boolean(
        node.querySelector(SELECTORS.prose) ||
          node.querySelector(SELECTORS.carousel) ||
          node.querySelector(SELECTORS.directUserBubble)
      );
    });

  const style = window.getComputedStyle(root);
  const shouldReverse =
    root.classList.contains("flex-col-reverse") || style.flexDirection === "column-reverse";

  return shouldReverse ? items.reverse() : items;
}

export function parseHiddenMessageTitle(container) {
  const hiddenTitle = container.querySelector(SELECTORS.hiddenMessageTitle);
  const text = normalizeBreaks(hiddenTitle?.textContent || "");
  return text ? cleanModelName(text) : "";
}

export function getDetachedModelName(node) {
  const raw = normalizeBreaks(node?.textContent || "").replace(/\s+/g, " ").trim();
  return raw ? cleanModelName(raw) : "";
}

export function readSlideModelName(slide) {
  const chip = slide.querySelector(SELECTORS.battleModelName) || slide.querySelector(SELECTORS.directModelNameButton);
  const fromChip = getDetachedModelName(chip);
  if (fromChip) {
    return { name: fromChip, source: "chip" };
  }

  const fromHiddenTitle = parseHiddenMessageTitle(slide);
  if (fromHiddenTitle) {
    return { name: fromHiddenTitle, source: "hidden-title" };
  }

  return { name: "", source: "none" };
}

export function getComposerAnchor(chatArea) {
  const namedInput = chatArea.querySelector(SELECTORS.composerInput);
  const preferredInput = isVisibleFormField(namedInput) ? namedInput : null;
  const fallbackInput =
    preferredInput ||
    Array.from(chatArea.querySelectorAll("textarea, input[type='text'], [contenteditable='true']"))
      .filter(isVisibleFormField)
      .find((node) => node.closest("form"));

  if (!fallbackInput) {
    return null;
  }

  const form = fallbackInput.closest("form");
  if (!form) {
    return null;
  }

  return form.querySelector(SELECTORS.composerToolbar) || form;
}
