"use strict";

// Evidence-based chat mode detection for arena.ai / chat.lmsys.org.
//
// Before this logic existed any carousel with slides in the chat made the
// extension report "Side-by-Side". Since Arena renders "here are two answers,
// pick the better one" inside a Direct chat with the very same carousel/slide
// markup, that check produced a false "Side-by-Side" and a broken parse. Now
// the mode selector label decides first, and the carousel is only compared as
// evidence (same answer slot vs. two different model columns).
//
// The heuristics below are transferred verbatim from content.js v1.2.0.

import { isRenderedNode, ownTextOf } from "../../core/dom-utils.js";
import {
  GENERIC_MODEL_NAME_PATTERN,
  MODE_LABEL_PATTERNS,
  MODE_LABEL_SCOPE_SELECTOR,
  SELECTORS,
  getTimelineItems,
  getTimelineRoot,
  readSlideModelName
} from "./selectors.js";

export const MODE = {
  DIRECT: "direct",
  BATTLE: "battle"
};

export const MODE_OVERRIDE = {
  AUTO: "auto",
  DIRECT: MODE.DIRECT,
  BATTLE: MODE.BATTLE
};

export const CONFIDENCE = {
  MANUAL: "manual",
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low"
};

const DETECTION_CACHE_TTL_MS = 400;

let analysisCache = null;

// Reads every visible mode selector around the chat and turns its label into a
// vote for "direct" or "battle". Labels that mention both modes at once (an
// expanded dropdown, a merged value, a marketing banner) are ignored instead
// of being silently treated as "side-by-side".
export function readModeLabelEvidence(chatArea) {
  const evidence = {
    votes: [],
    sources: []
  };

  const scopeCandidates = [chatArea, chatArea.parentElement, document.querySelector("main"), document.body];
  const scopes = scopeCandidates.filter((scope, index) => {
    return scope && scopeCandidates.indexOf(scope) === index;
  });

  const seen = new Set();
  const consider = (value, source) => {
    const text = normalizeEvidenceText(value);
    if (!text || text.length > 64) {
      return;
    }

    const mentionsBattle = MODE_LABEL_PATTERNS.battle.test(text);
    const mentionsDirect = MODE_LABEL_PATTERNS.direct.test(text);
    if (mentionsBattle === mentionsDirect) {
      // Nothing matched, or both modes are mentioned -> useless as evidence.
      return;
    }

    evidence.votes.push(mentionsBattle ? MODE.BATTLE : MODE.DIRECT);
    evidence.sources.push(`${source}: "${text}"`);
  };

  scopes.forEach((scope) => {
    scope.querySelectorAll(MODE_LABEL_SCOPE_SELECTOR).forEach((node) => {
      if (seen.has(node) || !isRenderedNode(node)) {
        return;
      }

      seen.add(node);
      consider(node.getAttribute("aria-valuetext"), "aria-valuetext");
      consider(node.getAttribute("aria-label"), "aria-label");

      const targets = [node, ...Array.from(node.querySelectorAll("p, span, div, strong, b"))];
      targets.forEach((target) => {
        if (!isRenderedNode(target)) {
          return;
        }

        consider(ownTextOf(target), target === node ? "mode-selector" : "mode-selector-label");
      });
    });
  });

  return evidence;
}

function normalizeEvidenceText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function measureSlideLayout(slides) {
  if (slides.length < 2 || typeof slides[0].getBoundingClientRect !== "function") {
    return "unknown";
  }

  const rects = slides.map((slide) => slide.getBoundingClientRect());
  const usable = rects.filter((rect) => rect.width > 0 && rect.height > 0);
  if (usable.length < 2) {
    return "unknown";
  }

  const [first, second] = rects;
  const overlapX = Math.max(0, Math.min(first.right, second.right) - Math.max(first.left, second.left));
  const overlapY = Math.max(0, Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top));
  const overlapRatioX = overlapX / Math.max(1, Math.min(first.width, second.width));
  const overlapRatioY = overlapY / Math.max(1, Math.min(first.height, second.height));

  if (overlapRatioX > 0.6 && overlapRatioY > 0.6) {
    // Both answers are painted in the same slot -> slides of one carousel,
    // i.e. "pick one of two answers" inside a single chat column.
    return "stacked-slot";
  }

  if (overlapRatioY > 0.6 && overlapRatioX <= 0.1) {
    return "side-by-side-columns";
  }

  return "unknown";
}

export function analyzeChatStructure(chatArea) {
  const root = getTimelineRoot(chatArea);
  const items = getTimelineItems(chatArea);
  const analysis = {
    timelineFound: Boolean(root),
    itemCount: items.length,
    userCount: 0,
    plainAssistantCount: 0,
    carousels: [],
    slideLayout: "unknown"
  };

  items.forEach((item) => {
    if (item.querySelector(`${SELECTORS.directUserBubble} ${SELECTORS.prose}`)) {
      analysis.userCount += 1;
      return;
    }

    const carousel = item.querySelector(SELECTORS.carousel);
    if (!carousel) {
      analysis.plainAssistantCount += 1;
      return;
    }

    const slides = Array.from(carousel.querySelectorAll(SELECTORS.slide));
    const slideInfo = slides.map((slide) => {
      const model = readSlideModelName(slide);
      return {
        modelName: model.name,
        modelSource: model.source,
        proseCount: slide.querySelectorAll(SELECTORS.prose).length
      };
    });

    const layout = measureSlideLayout(slides);
    if (layout !== "unknown") {
      analysis.slideLayout = layout;
    }

    const namedSlides = slideInfo.filter((slide) => slide.modelName);
    const uniqueNames = new Set(namedSlides.map((slide) => slide.modelName.toLowerCase()));
    const concreteNames = new Set(
      namedSlides
        .map((slide) => slide.modelName)
        .filter((name) => !GENERIC_MODEL_NAME_PATTERN.test(name))
        .map((name) => name.toLowerCase())
    );

    analysis.carousels.push({
      slideCount: slides.length,
      namedSlideCount: namedSlides.length,
      uniqueNameCount: uniqueNames.size,
      concreteNameCount: concreteNames.size,
      hasVariantLabels: concreteNames.size === 0 && namedSlides.length === slides.length,
      slides: slideInfo
    });
  });

  return analysis;
}

// Mode detection reads the DOM (structure + geometry + labels). It is called
// from a MutationObserver, so the expensive part is cached for a short window.
export function getCachedEvidence(chatArea) {
  const now = Date.now();
  const cache = analysisCache;
  if (cache && cache.chatArea === chatArea && now - cache.at < DETECTION_CACHE_TTL_MS) {
    return cache.evidence;
  }

  const evidence = {
    analysis: analyzeChatStructure(chatArea),
    labelEvidence: readModeLabelEvidence(chatArea)
  };
  analysisCache = { chatArea, at: now, evidence };
  return evidence;
}

export function invalidateAnalysisCache() {
  analysisCache = null;
}

function buildDetection(mode, confidence, reason, signals, analysis) {
  return {
    mode,
    confidence,
    reason,
    signals,
    analysis: analysis || null
  };
}

/**
 * Mode detection = evidence, not a single selector.
 *
 * @param {Element} chatArea
 * @param {{ modeOverride?: string }} [options]
 */
export function detectChatMode(chatArea, options = {}) {
  if (!chatArea) {
    return buildDetection(MODE.DIRECT, CONFIDENCE.LOW, "no-chat-area", ["chat area was not found"], null);
  }

  const override = options.modeOverride || MODE_OVERRIDE.AUTO;
  const { analysis, labelEvidence } = getCachedEvidence(chatArea);
  const signals = [...labelEvidence.sources];

  if (override === MODE_OVERRIDE.DIRECT || override === MODE_OVERRIDE.BATTLE) {
    return buildDetection(
      override,
      CONFIDENCE.MANUAL,
      "manual-override",
      [`manual override: ${override}`, ...signals],
      analysis
    );
  }

  const battleVotes = labelEvidence.votes.filter((vote) => vote === MODE.BATTLE).length;
  const directVotes = labelEvidence.votes.filter((vote) => vote === MODE.DIRECT).length;

  if (battleVotes && !directVotes) {
    return buildDetection(MODE.BATTLE, CONFIDENCE.HIGH, "mode-selector-label", signals, analysis);
  }

  if (directVotes && !battleVotes) {
    return buildDetection(MODE.DIRECT, CONFIDENCE.HIGH, "mode-selector-label", signals, analysis);
  }

  if (!analysis.carousels.length) {
    return buildDetection(MODE.DIRECT, CONFIDENCE.HIGH, "no-carousel", signals, analysis);
  }

  const multiSlide = analysis.carousels.filter((carousel) => carousel.slideCount > 1);
  if (!multiSlide.length) {
    return buildDetection(MODE.DIRECT, CONFIDENCE.HIGH, "single-slide-carousel", signals, analysis);
  }

  signals.push(`carousels: ${analysis.carousels.length} (multi-slide: ${multiSlide.length})`);

  const concreteColumns = multiSlide.filter((carousel) => carousel.concreteNameCount > 1);
  const sharedAnswers = multiSlide.filter(
    (carousel) => carousel.namedSlideCount === carousel.slideCount && carousel.uniqueNameCount === 1
  );
  const variantOnly = multiSlide.filter((carousel) => carousel.hasVariantLabels);

  if (analysis.slideLayout === "side-by-side-columns") {
    signals.push("layout: two non-overlapping columns");
    return buildDetection(MODE.BATTLE, CONFIDENCE.HIGH, "side-by-side-layout", signals, analysis);
  }

  if (analysis.slideLayout === "stacked-slot") {
    signals.push("layout: both slides painted in the same slot");
    return buildDetection(MODE.DIRECT, CONFIDENCE.MEDIUM, "answers-in-one-slot", signals, analysis);
  }

  if (concreteColumns.length && !sharedAnswers.length && !variantOnly.length) {
    signals.push(`distinct model names on slides: ${concreteColumns.length} carousel(s)`);
    return buildDetection(MODE.BATTLE, CONFIDENCE.MEDIUM, "distinct-slide-models", signals, analysis);
  }

  if (variantOnly.length && !concreteColumns.length) {
    signals.push("slide labels look like answer variants (Response 1/2, Model A/B)");
    return buildDetection(MODE.DIRECT, CONFIDENCE.MEDIUM, "variant-slide-labels", signals, analysis);
  }

  if (sharedAnswers.length && !concreteColumns.length) {
    signals.push("both slides report the same model");
    return buildDetection(MODE.DIRECT, CONFIDENCE.MEDIUM, "shared-slide-models", signals, analysis);
  }

  // Unknown carousel: keep the export usable (Direct parses every slide as an
  // answer variant, nothing is lost) and flag it in the UI as uncertain.
  signals.push("carousel without reliable mode markers");
  return buildDetection(MODE.DIRECT, CONFIDENCE.LOW, "ambiguous-carousel", signals, analysis);
}

/** Backwards-compatible shim: the rest of the code only needs the mode itself. */
export function detectMode(chatArea, options) {
  if (!chatArea) {
    return null;
  }

  return detectChatMode(chatArea, options).mode;
}

/**
 * A confident verdict about a header label must not be overridden by a
 * low-confidence structural guess that appears while the chat is streaming.
 *
 * @param {{mode: string, confidence: string, reason: string}|null} previous
 * @param {object} detection fresh detection result
 */
export function resolveMode(previous, detection) {
  const stickyModes = [CONFIDENCE.MANUAL, CONFIDENCE.HIGH];
  if (
    previous &&
    previous.mode &&
    previous.confidence &&
    stickyModes.includes(previous.confidence) &&
    detection.confidence === CONFIDENCE.LOW &&
    detection.reason !== "manual-override"
  ) {
    return {
      ...detection,
      mode: previous.mode,
      confidence: previous.confidence,
      reason: `${previous.reason} (kept, new guess "${detection.reason}" is weak)`
    };
  }

  return detection;
}
