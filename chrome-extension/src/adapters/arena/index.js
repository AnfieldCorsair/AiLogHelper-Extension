"use strict";

// arena.ai / chat.lmsys.org adapter: DOM -> internal chat model ->
// ailog.schema.v1. This is the only Arena-specific parsing module; exporters
// never see the DOM, and this module never formats exports.

import { PlatformAdapter } from "../../core/adapter-base.js";
import { t } from "../../core/i18n.js";
import { cleanModelName, normalizeBreaks } from "../../core/dom-utils.js";
import { htmlToMarkdown, htmlToPlainText } from "../../core/html-to-md.js";
import { buildAiLog, makeConversationId } from "../../core/schema.js";
import {
  HOST_KIND,
  SELECTORS,
  SIDE,
  getChatArea,
  getComposerAnchor,
  getDetachedModelName,
  getHostKind,
  getTimelineItems,
  parseHiddenMessageTitle
} from "./selectors.js";
import {
  CONFIDENCE,
  MODE,
  MODE_OVERRIDE,
  analyzeChatStructure,
  detectChatMode,
  invalidateAnalysisCache,
  resolveMode
} from "./mode-detector.js";

export { MODE, MODE_OVERRIDE, CONFIDENCE };

const MEDIA_TAG_TO_KIND = {
  img: "image",
  video: "video",
  svg: "graphic",
  canvas: "canvas"
};

// --- message extraction ----------------------------------------------------

function cloneMessageForExport(contentNode) {
  const clone = contentNode.cloneNode(true);
  clone.querySelectorAll("script, style, iframe, object, embed, button, [aria-hidden='true']").forEach((node) => {
    node.remove();
  });

  const mediaNodes = Array.from(clone.querySelectorAll("img, svg, canvas, video"));
  const mediaTags = [];
  let mediaIndex = 0;

  mediaNodes.forEach((mediaNode) => {
    const nearestMedia = mediaNode.parentElement?.closest("img, svg, canvas, video");
    if (nearestMedia && nearestMedia !== mediaNode) {
      return;
    }

    mediaIndex += 1;
    mediaTags.push({ index: mediaIndex, kind: MEDIA_TAG_TO_KIND[mediaNode.tagName.toLowerCase()] || mediaNode.tagName.toLowerCase() });

    const placeholder = document.createElement("span");
    placeholder.className = "arena-exporter-media-placeholder";
    placeholder.textContent = ` ${t("media", { index: mediaIndex })} `;
    mediaNode.replaceWith(placeholder);
  });

  // XSS hardening for the HTML export path: drop inline event handlers and
  // javascript: URLs that survived the element blacklist above.
  Array.from(clone.querySelectorAll("*")).forEach((element) => {
    Array.from(element.attributes || []).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = String(attribute.value || "").trim().toLowerCase();
      if (name.startsWith("on")) {
        element.removeAttribute(attribute.name);
        return;
      }

      if ((name === "href" || name === "src" || name === "xlink:href") && value.startsWith("javascript:")) {
        element.removeAttribute(attribute.name);
      }
    });
  });

  return { node: clone, mediaTags };
}

function buildMessage(role, side, modelName, contentNode) {
  if (!contentNode) {
    return null;
  }

  const markdownClone = cloneMessageForExport(contentNode);
  const textClone = cloneMessageForExport(contentNode);
  const htmlClone = cloneMessageForExport(contentNode);
  const markdown = normalizeBreaks(htmlToMarkdown(markdownClone.node));
  const text = normalizeBreaks(htmlToPlainText(textClone.node));
  const html = htmlClone.node.innerHTML || "";

  if (!markdown && !text) {
    return null;
  }

  return {
    role,
    side: side || null,
    modelName: cleanModelName(modelName, side === SIDE.LEFT ? t("model.left") : side === SIDE.RIGHT ? t("model.right") : "AI"),
    html,
    markdown,
    text,
    attachments: markdownClone.mediaTags
  };
}

function parseArenaUserItem(item) {
  const bubble = item.querySelector(`${SELECTORS.directUserBubble} ${SELECTORS.prose}`);
  if (!bubble) {
    return null;
  }

  return {
    kind: "user",
    message: buildMessage("user", null, "User", bubble)
  };
}

// Collects every answer rendered in a timeline item. In a Direct chat Arena may
// put two candidate answers ("pick the better one") into the same carousel that
// Side-by-Side uses for two models. Each slide is a separate answer, never a
// lost message.
function collectAssistantAnswerNodes(item) {
  const carousel = item.querySelector(SELECTORS.carousel);

  if (carousel) {
    const slides = Array.from(carousel.querySelectorAll(SELECTORS.slide));
    const fromSlides = slides
      .map((slide) => ({
        node: slide.querySelector(`.bg-surface-primary ${SELECTORS.prose}`) || slide.querySelector(SELECTORS.prose),
        container: slide
      }))
      .filter((entry) => Boolean(entry.node));

    if (fromSlides.length) {
      return fromSlides;
    }

    const carouselProse = carousel.querySelector(SELECTORS.prose);
    return carouselProse ? [{ node: carouselProse, container: carousel }] : [];
  }

  const preferred = item.querySelector(`.bg-surface-primary ${SELECTORS.prose}`);
  const node = preferred || item.querySelector(SELECTORS.prose);
  return node ? [{ node, container: item }] : [];
}

function parseArenaAssistantItem(item) {
  const answers = collectAssistantAnswerNodes(item);
  if (!answers.length) {
    return null;
  }

  const fallbackName = parseDirectModelName(item);
  const total = answers.length;
  const messages = answers
    .map((answer, index) => {
      const slideName = getDetachedModelName(answer.container.querySelector(SELECTORS.battleModelName));
      const message = buildMessage("assistant", null, slideName || fallbackName, answer.node);
      if (!message) {
        return null;
      }

      message.variant = total > 1 ? { index: index + 1, total } : null;
      return message;
    })
    .filter(Boolean);

  if (!messages.length) {
    return null;
  }

  return {
    kind: "assistant",
    messages
  };
}

function parseDirectModelName(container) {
  const explicit = container.querySelector(SELECTORS.directModelNameButton);
  const fromExplicitHeader = cleanModelName(explicit?.textContent || "");
  if (fromExplicitHeader) {
    return fromExplicitHeader;
  }

  const fromHiddenTitle = parseHiddenMessageTitle(container);
  if (fromHiddenTitle) {
    return fromHiddenTitle;
  }

  return "AI";
}

function parseBattleModelName(container, side) {
  const explicit = container.querySelector(SELECTORS.battleModelName);
  const fromHeader = cleanModelName(explicit?.textContent || "");
  if (fromHeader) {
    return fromHeader;
  }

  const fromHiddenTitle = parseHiddenMessageTitle(container);
  if (fromHiddenTitle) {
    return fromHiddenTitle;
  }

  return side === SIDE.LEFT ? t("model.left") : t("model.right");
}

function parseArenaBattleSlide(slide, side) {
  if (!slide) {
    return null;
  }

  const proseNode = slide.querySelector(SELECTORS.prose);
  if (!proseNode) {
    return null;
  }

  return buildMessage("assistant", side, parseBattleModelName(slide, side), proseNode);
}

function parseArenaBattleItem(item) {
  const carousel = item.querySelector(SELECTORS.carousel);
  if (!carousel) {
    return null;
  }

  const slides = Array.from(carousel.querySelectorAll(SELECTORS.slide)).slice(0, 2);
  if (!slides.length) {
    return null;
  }

  const left = parseArenaBattleSlide(slides[0], SIDE.LEFT);
  const right = parseArenaBattleSlide(slides[1], SIDE.RIGHT);
  if (!left && !right) {
    return null;
  }

  return {
    kind: "battle",
    left,
    right
  };
}

function parseArenaDirect(chatArea) {
  const items = getTimelineItems(chatArea);
  const messages = [];
  let modelName = "";

  items.forEach((item) => {
    const userItem = parseArenaUserItem(item);
    if (userItem?.message) {
      messages.push(userItem.message);
      return;
    }

    const assistantItem = parseArenaAssistantItem(item);
    if (!assistantItem) {
      return;
    }

    assistantItem.messages.forEach((message) => {
      messages.push(message);
      if (!modelName && assistantItem.messages.length === 1) {
        modelName = message.modelName;
      }
    });
  });

  return {
    mode: MODE.DIRECT,
    modelName: cleanModelName(modelName, "AI"),
    messages
  };
}

function parseArenaBattle(chatArea) {
  const items = getTimelineItems(chatArea);
  const rounds = [];
  let pendingUser = null;
  let leftModel = "";
  let rightModel = "";

  items.forEach((item) => {
    const userItem = parseArenaUserItem(item);
    if (userItem?.message) {
      if (pendingUser) {
        rounds.push({
          user: pendingUser,
          left: null,
          right: null
        });
      }

      pendingUser = userItem.message;
      return;
    }

    const battleItem = parseArenaBattleItem(item);
    if (battleItem) {
      leftModel = leftModel || battleItem.left?.modelName || "";
      rightModel = rightModel || battleItem.right?.modelName || "";
      rounds.push({
        user: pendingUser,
        left: battleItem.left || null,
        right: battleItem.right || null
      });
      pendingUser = null;
    }
  });

  if (pendingUser) {
    rounds.push({
      user: pendingUser,
      left: null,
      right: null
    });
  }

  return {
    mode: MODE.BATTLE,
    leftModel: cleanModelName(leftModel, "Left Model"),
    rightModel: cleanModelName(rightModel, "Right Model"),
    rounds
  };
}

function parseGenericDirect(chatArea) {
  const candidates = Array.from(
    chatArea.querySelectorAll(".message, .message-row, .message-wrap, [class*='message']")
  ).filter((node) => node.querySelector("p, pre, code"));

  const messages = [];
  candidates.forEach((node) => {
    const className = node.className || "";
    const isUser = /\buser\b/i.test(className);
    const isAssistant = /\bbot\b|\bassistant\b|\bmodel\b/i.test(className);
    if (!isUser && !isAssistant) {
      return;
    }

    const message = buildMessage(
      isUser ? "user" : "assistant",
      null,
      isUser ? "User" : "AI",
      node
    );

    if (message) {
      messages.push(message);
    }
  });

  return {
    mode: MODE.DIRECT,
    modelName: "AI",
    messages
  };
}

function hasExportableContent(chat) {
  if (!chat) {
    return false;
  }

  if (chat.mode === MODE.DIRECT) {
    return Array.isArray(chat.messages) && chat.messages.length > 0;
  }

  return Array.isArray(chat.rounds) && chat.rounds.some((round) => round.user || round.left || round.right);
}

// A transcript is only useful if it contains model answers. A battle parse of
// a Direct chat happily returns "user messages only", which looks like a
// successful export while all the answers are silently missing.
function hasAssistantAnswers(chat) {
  if (!chat) {
    return false;
  }

  if (chat.mode === MODE.DIRECT) {
    return Array.isArray(chat.messages) && chat.messages.some((message) => message.role === "assistant");
  }

  return Array.isArray(chat.rounds) && chat.rounds.some((round) => round.left || round.right);
}

/**
 * Full parse pipeline for one page: resolve mode (with manual override and
 * sticky confidence), run the primary parser, rescue with the other parser
 * when detection was wrong, fall back to the generic parser on LMSYS.
 *
 * @returns {{ chat: object, detection: object, note: string }}
 */
export function parseChat(chatArea, options = {}) {
  const detection = resolveMode(
    options.previous || null,
    detectChatMode(chatArea, { modeOverride: options.modeOverride || MODE_OVERRIDE.AUTO })
  );
  const mode = detection.mode;
  if (!mode) {
    throw new Error(t("error.mode"));
  }

  const hostKind = options.hostKind || getHostKind(options.url || "");
  const primaryParser = mode === MODE.BATTLE ? parseArenaBattle : parseArenaDirect;
  const rescueParser = mode === MODE.BATTLE ? parseArenaDirect : parseArenaBattle;

  const arenaChat = primaryParser(chatArea);
  if (hasExportableContent(arenaChat) && hasAssistantAnswers(arenaChat)) {
    return { chat: arenaChat, detection, note: "" };
  }

  // Detection may still be wrong on an Arena build we have not seen yet.
  // Instead of failing (or exporting prompts without answers), rescue the
  // export with the other parsing strategy and tell the user what happened.
  const rescueChat = rescueParser(chatArea);
  if (hasExportableContent(rescueChat) && hasAssistantAnswers(rescueChat)) {
    return { chat: rescueChat, detection, note: t("status.modeFallback", { mode: rescueChat.mode }) };
  }

  if (hostKind === HOST_KIND.LMSYS || hostKind === HOST_KIND.OTHER) {
    const genericDirect = parseGenericDirect(chatArea);
    if (hasExportableContent(genericDirect)) {
      return { chat: genericDirect, detection, note: "" };
    }
  }

  if (hasExportableContent(arenaChat)) {
    return { chat: arenaChat, detection, note: "" };
  }

  if (hasExportableContent(rescueChat)) {
    return { chat: rescueChat, detection, note: t("status.modeFallback", { mode: rescueChat.mode }) };
  }

  throw new Error(t("error.noMessages"));
}

// --- internal chat model -> ailog.schema.v1 --------------------------------

function chatIdFromUrl(url) {
  try {
    const parsed = new URL(String(url));
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments.length ? segments[segments.length - 1] : "root";
  } catch (error) {
    return "root";
  }
}

function pushDirectTurns(turns, chat) {
  let variantGroupStart = null;

  chat.messages.forEach((message) => {
    const position = turns.length;
    const isVariant = Boolean(message.variant && message.variant.total > 1);

    if (isVariant && message.variant.index === 1) {
      variantGroupStart = position;
    }

    turns.push({
      index: position,
      role: message.role === "user" ? "user" : "model",
      slot: null,
      variant_of: isVariant ? variantGroupStart : null,
      variant_index: isVariant ? message.variant.index : null,
      model_name: message.role === "user" ? null : message.modelName || null,
      created_at: null,
      text: message.markdown || message.text || "",
      format: message.markdown ? "markdown" : "plain",
      thoughts: [],
      attachments: message.attachments || [],
      metrics: null,
      plain: message.text || "",
      html: message.html || ""
    });
  });
}

function pushBattleTurns(turns, rounds) {
  const roundRefs = [];

  rounds.forEach((round, roundIndex) => {
    const ref = { index: roundIndex, user: null, left: null, right: null };

    const push = (message, slot, key) => {
      if (!message) {
        return;
      }

      const position = turns.length;
      ref[key] = position;
      turns.push({
        index: position,
        role: message.role === "user" ? "user" : "model",
        slot,
        variant_of: null,
        variant_index: null,
        model_name: message.role === "user" ? null : message.modelName || null,
        created_at: null,
        text: message.markdown || message.text || "",
        format: message.markdown ? "markdown" : "plain",
        thoughts: [],
        attachments: message.attachments || [],
        metrics: null,
        plain: message.text || "",
        html: message.html || ""
      });
    };

    push(round.user, null, "user");
    push(round.left, "A", "left");
    push(round.right, "B", "right");
    roundRefs.push(ref);
  });

  return roundRefs;
}

/**
 * Convert the internal parse result into a complete ailog.schema.v1 document.
 * diagnostics never contains user chat text — only reasons and counters.
 */
export function chatToDoc(chat, context = {}) {
  const detection = context.detection || { reason: "", confidence: null, analysis: null };
  const url = context.url || "";
  const platform = context.platform || getHostKind(url);
  const chatId = chatIdFromUrl(url);
  const turns = [];
  let rounds = [];

  if (chat.mode === MODE.BATTLE) {
    rounds = pushBattleTurns(turns, chat.rounds || []);
  } else {
    pushDirectTurns(turns, chat);
  }

  const warnings = [];
  if (context.note) {
    warnings.push(`parser-fallback:${chat.mode}`);
  }
  if (detection.confidence === CONFIDENCE.LOW) {
    warnings.push("mode-low-confidence");
  }

  const analysis = detection.analysis || null;
  const userTurns = turns.filter((turn) => turn.role === "user").length;
  const variantTurns = turns.filter((turn) => turn.variant_index !== null).length;

  return buildAiLog({
    id: makeConversationId(platform, chatId, url),
    source: {
      platform,
      url,
      chat_id: chatId,
      captured_at: context.capturedAt || new Date().toISOString(),
      extractor: context.extractor || "ailog-helper-extension/dev"
    },
    conversation: {
      title: context.title || (chat.mode === MODE.BATTLE ? t("title.battle") : t("title.direct")),
      mode: chat.mode === MODE.BATTLE ? "side_by_side" : "direct",
      mode_confidence: detection.confidence ?? null,
      models:
        chat.mode === MODE.BATTLE
          ? [chat.leftModel, chat.rightModel]
          : [chat.modelName || "AI"],
      system_instruction: null,
      run_settings: null,
      tags_hint: null
    },
    turns,
    battle: {
      enabled: chat.mode === MODE.BATTLE,
      rounds
    },
    diagnostics: {
      detection_reason: detection.reason || "",
      warnings,
      stats: {
        turnCount: turns.length,
        userTurns,
        modelTurns: turns.length - userTurns,
        variantTurns,
        timelineItems: analysis ? analysis.itemCount : 0,
        carousels: analysis ? analysis.carousels.length : 0,
        modeConfidence: detection.confidence || "unknown",
        rescueApplied: Boolean(context.note)
      }
    }
  });
}

function mapContractConfidence(internalConfidence) {
  if (internalConfidence === CONFIDENCE.LOW) {
    return "low";
  }

  if (!internalConfidence) {
    return "none";
  }

  return "high";
}

// --- the adapter ------------------------------------------------------------

export class ArenaAdapter extends PlatformAdapter {
  constructor() {
    super();
    this.id = "arena";
    this.version = "1.0.0";
  }

  matches(url) {
    const host = String(url?.hostname || "").toLowerCase();
    return host === "arena.ai" || host.endsWith(".arena.ai") || host === "chat.lmsys.org";
  }

  /** Contract surface: schema-mode detection (no manual override). */
  detect(doc) {
    const chatArea = getChatArea(doc);
    if (!chatArea) {
      return { matched: false, confidence: "none", mode: "direct", reason: "no-chat-area" };
    }

    const detection = detectChatMode(chatArea, { modeOverride: MODE_OVERRIDE.AUTO });
    return {
      matched: true,
      confidence: mapContractConfidence(detection.confidence),
      mode: detection.mode === MODE.BATTLE ? "side_by_side" : "direct",
      reason: detection.reason,
      // additive detail for the UI (internal mode vocabulary is direct/battle)
      internal: {
        mode: detection.mode,
        confidence: detection.confidence,
        signals: detection.signals,
        analysis: detection.analysis
      }
    };
  }

  /** Contract surface: full extraction into ailog.schema.v1. */
  extract(doc, options = {}) {
    const chatArea = getChatArea(doc);
    if (!chatArea) {
      throw new Error(t("error.chatContainer"));
    }

    const url = options.url || doc.location?.href || "";
    const { chat, detection, note } = parseChat(chatArea, {
      modeOverride: options.modeOverride,
      previous: options.previous,
      hostKind: getHostKind(url),
      url
    });

    const ailog = chatToDoc(chat, {
      detection,
      note,
      url,
      platform: getHostKind(url),
      title: options.title || "",
      capturedAt: options.capturedAt,
      extractor: options.extractor
    });

    return {
      doc: ailog,
      diagnostics: {
        note,
        detectionReason: detection.reason,
        confidence: detection.confidence,
        rescueApplied: Boolean(note),
        stats: ailog.diagnostics.stats
      }
    };
  }

  getCapabilities() {
    return {
      thoughts: false,
      sideBySide: true,
      variants: true,
      runSettings: false,
      attachments: true,
      rangeSelection: false
    };
  }

  /** Selector metadata and counters ONLY — never chat text. */
  getDiagnostics(doc) {
    const chatArea = getChatArea(doc);
    const analysis = chatArea ? analyzeChatStructure(chatArea) : null;

    return {
      selectors: {
        "chat-area": Boolean(chatArea),
        timeline: analysis ? analysis.timelineFound : false,
        composer: chatArea ? Boolean(getComposerAnchor(chatArea)) : false
      },
      counters: {
        timelineItems: analysis ? analysis.itemCount : 0,
        userMessages: analysis ? analysis.userCount : 0,
        plainAnswers: analysis ? analysis.plainAssistantCount : 0,
        carousels: analysis ? analysis.carousels.length : 0,
        slides: analysis
          ? analysis.carousels.reduce((total, carousel) => total + carousel.slideCount, 0)
          : 0
      }
    };
  }

  // --- extras used by the content entry (beyond the contract) ---------------

  getChatArea(doc) {
    return getChatArea(doc);
  }

  /** Full parse pipeline (mode resolution + rescue chain). */
  parseChat(chatArea, options) {
    return parseChat(chatArea, options);
  }

  /** Resolve the current mode without requiring a composer anchor. */
  resolveDetection(doc, options = {}) {
    const chatArea = getChatArea(doc);
    if (!chatArea) {
      return null;
    }

    return resolveMode(
      options.previous || null,
      detectChatMode(chatArea, { modeOverride: options.modeOverride || MODE_OVERRIDE.AUTO })
    );
  }

  /** Mount context for the widget: chat area, composer anchor, resolved mode. */
  getUIContext(doc, options = {}) {
    const chatArea = getChatArea(doc);
    if (!chatArea) {
      return null;
    }

    const anchor = getComposerAnchor(chatArea);
    if (!anchor) {
      return null;
    }

    const detection = resolveMode(
      options.previous || null,
      detectChatMode(chatArea, { modeOverride: options.modeOverride || MODE_OVERRIDE.AUTO })
    );

    return { chatArea, anchor, detection };
  }

  /** Short profile line for the Simple view (model names only). */
  getProfile(doc, options = {}) {
    const chatArea = getChatArea(doc);
    if (!chatArea) {
      return "";
    }

    try {
      const { chat } = parseChat(chatArea, {
        modeOverride: options.modeOverride,
        hostKind: getHostKind(options.url || doc.location?.href || ""),
        url: options.url || doc.location?.href || ""
      });

      if (chat.mode === MODE.BATTLE) {
        return `${chat.leftModel} vs ${chat.rightModel}`;
      }

      return chat.modelName || "";
    } catch (error) {
      return "";
    }
  }
}

export const arenaAdapter = new ArenaAdapter();
export { invalidateAnalysisCache };
