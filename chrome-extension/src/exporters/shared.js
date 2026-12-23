"use strict";

// Shared exporter plumbing. Everything here operates strictly on an
// ailog.schema.v1 document — no DOM access, no page knowledge.

import { t } from "../core/i18n.js";
import { normalizeBreaks, trimPreservingBlankLines } from "../core/dom-utils.js";

export const FORMAT = {
  TXT: "txt",
  MD: "md",
  PDF: "pdf",
  HTML: "html",
  JSON: "json",
  JSONL: "jsonl",
  CSV: "csv",
  TSV: "tsv"
};

export const NAMING = {
  NUMBERED: "numbered",
  SIDE: "side",
  GENERIC: "generic",
  HEADER: "header",
  PER_MESSAGE: "per-message"
};

export const SEPARATOR = {
  BLANK: "blank",
  LINE: "line",
  WIDE: "wide",
  CUSTOM: "custom"
};

/**
 * Export actions (legacy ids kept for compatibility with v1.2.0).
 * When `action` is null every turn is exported ("full" semantics).
 */
export const ACTION_IDS = Object.freeze([
  "direct-full",
  "direct-user-only",
  "direct-model-only",
  "battle-full",
  "battle-left-chat",
  "battle-right-chat",
  "battle-user-only",
  "battle-left-only",
  "battle-right-only"
]);

export function separatorValue(settings) {
  if (!settings.includeSeparators) {
    return "\n\n";
  }

  switch (settings.separatorStyle) {
    case SEPARATOR.BLANK:
      return "\n\n";
    case SEPARATOR.WIDE:
      return "\n".repeat(9);
    case SEPARATOR.CUSTOM:
      return `\n\n${trimPreservingBlankLines(settings.customSeparator || "")}\n\n`;
    case SEPARATOR.LINE:
    default:
      return "\n\n\n\n";
  }
}

function sideOfTurn(turn) {
  if (turn.slot === "A") {
    return "left";
  }

  if (turn.slot === "B") {
    return "right";
  }

  return null;
}

function variantSuffix(entry) {
  if (!entry?.variant || entry.variant.total < 2) {
    return "";
  }

  return ` (${t("label.variant", { index: entry.variant.index, total: entry.variant.total })})`;
}

function assistantLabelForMessage(entry, chatMode, naming) {
  if (naming === NAMING.PER_MESSAGE) {
    return `${entry.modelName || "AI"}${variantSuffix(entry)}`;
  }

  if (chatMode === "battle") {
    if (naming === NAMING.SIDE || naming === NAMING.HEADER) {
      return entry.side === "right" ? t("label.right") : t("label.left");
    }

    if (naming === NAMING.NUMBERED) {
      return entry.side === "right" ? t("label.two") : t("label.one");
    }

    return entry.side === "right" ? t("label.rightAI") : t("label.leftAI");
  }

  return `${t("label.ai")}${variantSuffix(entry)}`;
}

function buildHeaderLines(doc, naming) {
  if (naming !== NAMING.HEADER) {
    return [];
  }

  if (doc.conversation.mode !== "side_by_side") {
    return [`Chat with: ${doc.conversation.models[0] || "AI"}`];
  }

  return [
    `Left model: ${doc.conversation.models[0] || ""}`,
    `Right model: ${doc.conversation.models[1] || ""}`
  ];
}

function variantTotals(doc) {
  const totals = new Map();
  doc.turns.forEach((turn) => {
    if (turn.variant_of !== null && turn.variant_of !== undefined && turn.variant_index !== null) {
      totals.set(turn.variant_of, (totals.get(turn.variant_of) || 0) + 1);
    }
  });

  return totals;
}

function turnToEntry(turn, totals, chatMode, naming) {
  const variantIndex = turn.variant_index;
  const total = variantIndex !== null && turn.variant_of !== null ? totals.get(turn.variant_of) || 0 : 0;
  const variant = variantIndex !== null && total > 1 ? { index: variantIndex, total } : null;
  const entry = {
    role: turn.role,
    side: sideOfTurn(turn),
    variant,
    modelName: turn.model_name || "",
    html: turn.html || "",
    text: "",
    markdown: "",
    label: ""
  };

  const plain = typeof turn.plain === "string" && turn.plain
    ? turn.plain
    : turn.format === "plain"
      ? turn.text
      : "";
  const markdown = turn.format === "markdown" ? turn.text : "";

  entry.text = normalizeBreaks(plain || markdown || "") || t("fallback.noText");
  entry.markdown = normalizeBreaks(markdown || plain || "") || t("fallback.noText");
  entry.label =
    turn.role === "user" ? t("label.user") : assistantLabelForMessage(entry, chatMode, naming);

  return entry;
}

/**
 * Selection matrix shared by every exporter. Rules mirror ArenaAiLogs v1.2.0
 * exactly:
 *   - direct document: unknown actions export everything;
 *   - battle document: unknown actions select nothing (emptySelection error).
 *
 * @param {object} doc ailog.schema.v1 document
 * @param {string|null} action legacy action id or null for "full"
 * @returns {Array<object>} selected turns in export order
 */
export function selectTurns(doc, action = null) {
  const isBattle = doc.conversation.mode === "side_by_side";
  const selected = [];

  if (isBattle) {
    (doc.battle.rounds || []).forEach((round) => {
      const refs = [];
      switch (action) {
        case null:
        case "battle-full":
          refs.push(round.user, round.left, round.right);
          break;
        case "battle-left-chat":
          refs.push(round.user, round.left);
          break;
        case "battle-right-chat":
          refs.push(round.user, round.right);
          break;
        case "battle-user-only":
          refs.push(round.user);
          break;
        case "battle-left-only":
          refs.push(round.left);
          break;
        case "battle-right-only":
          refs.push(round.right);
          break;
        default:
          break;
      }

      refs.forEach((ref) => {
        if (ref !== null && ref !== undefined && doc.turns[ref]) {
          selected.push(doc.turns[ref]);
        }
      });
    });

    return selected;
  }

  return doc.turns.filter((turn) => {
    if (action === "direct-user-only" && turn.role !== "user") {
      return false;
    }

    if (action === "direct-model-only" && turn.role !== "model") {
      return false;
    }

    return true;
  });
}

/**
 * Project an ailog.schema.v1 document into labelled transcript entries.
 *
 * @param {object} doc  ailog.schema.v1 document
 * @param {{ action?: string|null, naming?: string }} options
 */
export function buildEntries(doc, options = {}) {
  const action = options.action ?? null;
  const naming = options.naming || NAMING.GENERIC;
  const isBattle = doc.conversation.mode === "side_by_side";
  const totals = variantTotals(doc);
  const entries = [];

  selectTurns(doc, action).forEach((turn) => {
    entries.push(turnToEntry(turn, totals, isBattle ? "battle" : "direct", naming));
  });

  if (!entries.length) {
    throw new Error(t("error.emptySelection"));
  }

  if (naming === NAMING.NUMBERED) {
    entries.forEach((entry, index) => {
      entry.label = `#${index + 1}${variantSuffix(entry)}`;
    });
  }

  return {
    mode: isBattle ? "battle" : "direct",
    title: isBattle ? t("title.battle") : t("title.direct"),
    headerLines: buildHeaderLines(doc, naming),
    actionId: action,
    entries
  };
}

// --- local encoding helpers (no DOM) ---------------------------------------

export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }

  return btoa(binary);
}

export function dataUriFromString(mimeType, value) {
  const bytes = new TextEncoder().encode(value);
  return `data:${mimeType};base64,${arrayBufferToBase64(bytes.buffer)}`;
}
