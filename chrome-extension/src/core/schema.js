"use strict";

// Canonical data contract shared by the extension and the desktop analyzer:
// ailog.schema.v1. This module is the single place that knows the wire format:
// builders, validators and the integrity hash live here. Exporters consume
// documents produced by this module and never touch the DOM.

export const SCHEMA_ID = "ailog.schema.v1";

export const CONVERSATION_MODES = Object.freeze(["direct", "side_by_side", "multi_variant"]);
export const TURN_ROLES = Object.freeze(["user", "model", "system"]);
export const TURN_SLOTS = Object.freeze(["A", "B"]);
export const TURN_FORMATS = Object.freeze(["markdown", "plain", "html"]);

// ---------------------------------------------------------------------------
// sha256 (pure JS, synchronous).
//
// Privacy-First: no external code, no crypto.subtle dependency (content
// scripts and the Node test runner must both work without async plumbing).
// ---------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function rotr32(value, bits) {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0;
}

/** sha256 of a string (UTF-8), lowercase hex. */
export function sha256Hex(message) {
  const bytes = new TextEncoder().encode(String(message));
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 8) >> 6) + 1) * 64;
  const buffer = new Uint8Array(paddedLength);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;

  const view = new DataView(buffer.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const schedule = new Uint32Array(64);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      schedule[index] = view.getUint32(offset + index * 4, false);
    }

    for (let index = 16; index < 64; index += 1) {
      const previous = schedule[index - 15];
      const recent = schedule[index - 2];
      const sigma0 = rotr32(previous, 7) ^ rotr32(previous, 18) ^ (previous >>> 3);
      const sigma1 = rotr32(recent, 17) ^ rotr32(recent, 19) ^ (recent >>> 10);
      schedule[index] = (schedule[index - 16] + sigma0 + schedule[index - 7] + sigma1) >>> 0;
    }

    let a = state[0];
    let b = state[1];
    let c = state[2];
    let d = state[3];
    let e = state[4];
    let f = state[5];
    let g = state[6];
    let h = state[7];

    for (let index = 0; index < 64; index += 1) {
      const sigma1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const choose = (e & f) ^ (~e & g);
      const temp1 = (h + sigma1 + choose + SHA256_K[index] + schedule[index]) >>> 0;
      const sigma0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sigma0 + majority) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    state[0] = (state[0] + a) >>> 0;
    state[1] = (state[1] + b) >>> 0;
    state[2] = (state[2] + c) >>> 0;
    state[3] = (state[3] + d) >>> 0;
    state[4] = (state[4] + e) >>> 0;
    state[5] = (state[5] + f) >>> 0;
    state[6] = (state[6] + g) >>> 0;
    state[7] = (state[7] + h) >>> 0;
  }

  let digest = "";
  for (let index = 0; index < state.length; index += 1) {
    digest += state[index].toString(16).padStart(8, "0");
  }

  return digest;
}

/**
 * Content hash over the conversation payload. Definition (stable across
 * modules): sha256 of the canonical JSON of every turn's content fields in
 * index order. Diagnostics and source metadata are deliberately excluded so
 * that a re-export of an unchanged chat yields the same hash (deduplication
 * and bookmark preservation in the analyzer rely on this).
 */
export function computeContentHash(turns) {
  const canonical = (Array.isArray(turns) ? turns : []).map((turn) => ({
    index: turn.index,
    role: turn.role,
    slot: turn.slot ?? null,
    variant_of: turn.variant_of ?? null,
    variant_index: turn.variant_index ?? null,
    model_name: turn.model_name ?? null,
    text: turn.text ?? "",
    format: turn.format ?? "plain",
    thoughts: Array.isArray(turn.thoughts) ? turn.thoughts : [],
    attachments: Array.isArray(turn.attachments) ? turn.attachments : []
  }));

  return `sha256:${sha256Hex(JSON.stringify(canonical))}`;
}

/** Deterministic conversation id derived from platform + chat identity. */
export function makeConversationId(platform, chatId, url) {
  return `ailog_${sha256Hex(`${platform}\n${chatId || ""}\n${url || ""}`).slice(0, 32)}`;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

/**
 * Build a complete ailog.schema.v1 document.
 *
 * Optional extensions (additive, safe for older readers):
 *   - turn.plain  : plain-text version of the message (TXT/CSV fidelity)
 *   - turn.html   : sanitized HTML version of the message (HTML export fidelity)
 * Everything else follows the contract from the architecture specification.
 */
export function buildAiLog({ id, source, conversation, turns, battle, diagnostics }) {
  const safeTurns = (Array.isArray(turns) ? turns : []).map((turn, position) => ({
    index: typeof turn.index === "number" ? turn.index : position,
    role: turn.role,
    slot: turn.slot ?? null,
    variant_of: turn.variant_of ?? null,
    variant_index: turn.variant_index ?? null,
    model_name: turn.model_name ?? null,
    created_at: turn.created_at ?? null,
    text: typeof turn.text === "string" ? turn.text : "",
    format: turn.format || "plain",
    thoughts: Array.isArray(turn.thoughts) ? turn.thoughts : [],
    attachments: Array.isArray(turn.attachments) ? turn.attachments : [],
    metrics: turn.metrics ?? null,
    // optional extensions
    ...(typeof turn.plain === "string" ? { plain: turn.plain } : {}),
    ...(typeof turn.html === "string" ? { html: turn.html } : {})
  }));

  const doc = {
    schema: SCHEMA_ID,
    id,
    source: {
      platform: source.platform,
      url: source.url,
      chat_id: source.chat_id ?? null,
      captured_at: source.captured_at,
      extractor: source.extractor
    },
    conversation: {
      title: conversation.title ?? "",
      mode: conversation.mode,
      mode_confidence: conversation.mode_confidence ?? null,
      models: Array.isArray(conversation.models) ? conversation.models : [],
      system_instruction: conversation.system_instruction ?? null,
      run_settings: conversation.run_settings ?? null,
      tags_hint: conversation.tags_hint ?? null
    },
    turns: safeTurns,
    battle: {
      enabled: Boolean(battle && battle.enabled),
      rounds: battle && Array.isArray(battle.rounds) ? battle.rounds : []
    },
    diagnostics: {
      detection_reason: diagnostics?.detection_reason ?? "",
      warnings: Array.isArray(diagnostics?.warnings) ? diagnostics.warnings : [],
      stats: diagnostics?.stats && typeof diagnostics.stats === "object" ? diagnostics.stats : {}
    },
    integrity: {
      content_hash: computeContentHash(safeTurns),
      turn_count: safeTurns.length
    }
  };

  return doc;
}

function pushError(errors, path, message) {
  errors.push(`${path}: ${message}`);
}

/**
 * Structural validator for ailog.schema.v1.
 * Returns { ok, errors } — errors are path-addressed strings, never content.
 */
export function validateAiLog(doc) {
  const errors = [];

  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, errors: ["doc: must be an object"] };
  }

  if (doc.schema !== SCHEMA_ID) {
    pushError(errors, "schema", `must be "${SCHEMA_ID}"`);
  }

  if (!isNonEmptyString(doc.id)) {
    pushError(errors, "id", "must be a non-empty string");
  }

  if (!doc.source || typeof doc.source !== "object") {
    pushError(errors, "source", "must be an object");
  } else {
    if (!isNonEmptyString(doc.source.platform)) {
      pushError(errors, "source.platform", "must be a non-empty string");
    }
    if (!isNonEmptyString(doc.source.url)) {
      pushError(errors, "source.url", "must be a non-empty string");
    }
    if (doc.source.chat_id !== null && !isNonEmptyString(doc.source.chat_id)) {
      pushError(errors, "source.chat_id", "must be a string or null");
    }
    if (!isNonEmptyString(doc.source.captured_at)) {
      pushError(errors, "source.captured_at", "must be an ISO timestamp string");
    }
    if (!isNonEmptyString(doc.source.extractor)) {
      pushError(errors, "source.extractor", "must be a non-empty string");
    }
  }

  if (!doc.conversation || typeof doc.conversation !== "object") {
    pushError(errors, "conversation", "must be an object");
  } else {
    if (typeof doc.conversation.title !== "string") {
      pushError(errors, "conversation.title", "must be a string");
    }
    if (!CONVERSATION_MODES.includes(doc.conversation.mode)) {
      pushError(errors, "conversation.mode", `must be one of ${CONVERSATION_MODES.join(", ")}`);
    }
    if (!Array.isArray(doc.conversation.models)) {
      pushError(errors, "conversation.models", "must be an array");
    }
  }

  if (!Array.isArray(doc.turns)) {
    pushError(errors, "turns", "must be an array");
  } else {
    doc.turns.forEach((turn, position) => {
      const path = `turns[${position}]`;
      if (!turn || typeof turn !== "object") {
        pushError(errors, path, "must be an object");
        return;
      }

      if (turn.index !== position) {
        pushError(errors, `${path}.index`, "must match array position");
      }
      if (!TURN_ROLES.includes(turn.role)) {
        pushError(errors, `${path}.role`, `must be one of ${TURN_ROLES.join(", ")}`);
      }
      if (turn.slot !== null && turn.slot !== undefined && !TURN_SLOTS.includes(turn.slot)) {
        pushError(errors, `${path}.slot`, "must be A, B or null");
      }
      if (turn.variant_index !== null && turn.variant_index !== undefined && typeof turn.variant_index !== "number") {
        pushError(errors, `${path}.variant_index`, "must be a number or null");
      }
      if (turn.variant_of !== null && turn.variant_of !== undefined && typeof turn.variant_of !== "number") {
        pushError(errors, `${path}.variant_of`, "must be a number or null");
      }
      if (turn.model_name !== null && turn.model_name !== undefined && typeof turn.model_name !== "string") {
        pushError(errors, `${path}.model_name`, "must be a string or null");
      }
      if (turn.created_at !== null && turn.created_at !== undefined && typeof turn.created_at !== "string") {
        pushError(errors, `${path}.created_at`, "must be a string or null");
      }
      if (typeof turn.text !== "string") {
        pushError(errors, `${path}.text`, "must be a string");
      }
      if (!TURN_FORMATS.includes(turn.format)) {
        pushError(errors, `${path}.format`, `must be one of ${TURN_FORMATS.join(", ")}`);
      }
      if (!Array.isArray(turn.thoughts)) {
        pushError(errors, `${path}.thoughts`, "must be an array");
      }
      if (!Array.isArray(turn.attachments)) {
        pushError(errors, `${path}.attachments`, "must be an array");
      }
    });
  }

  if (!doc.battle || typeof doc.battle !== "object") {
    pushError(errors, "battle", "must be an object");
  } else {
    if (typeof doc.battle.enabled !== "boolean") {
      pushError(errors, "battle.enabled", "must be a boolean");
    }
    if (!Array.isArray(doc.battle.rounds)) {
      pushError(errors, "battle.rounds", "must be an array");
    } else if (Array.isArray(doc.turns)) {
      doc.battle.rounds.forEach((round, position) => {
        const path = `battle.rounds[${position}]`;
        if (!round || typeof round !== "object") {
          pushError(errors, path, "must be an object");
          return;
        }

        ["user", "left", "right"].forEach((key) => {
          const value = round[key];
          if (value !== null && value !== undefined) {
            if (typeof value !== "number" || !doc.turns[value]) {
              pushError(errors, `${path}.${key}`, "must reference an existing turn index");
            }
          }
        });
      });
    }
  }

  if (!doc.diagnostics || typeof doc.diagnostics !== "object") {
    pushError(errors, "diagnostics", "must be an object");
  } else {
    if (typeof doc.diagnostics.detection_reason !== "string") {
      pushError(errors, "diagnostics.detection_reason", "must be a string");
    }
    if (!Array.isArray(doc.diagnostics.warnings)) {
      pushError(errors, "diagnostics.warnings", "must be an array");
    }
    if (!doc.diagnostics.stats || typeof doc.diagnostics.stats !== "object") {
      pushError(errors, "diagnostics.stats", "must be an object");
    }
  }

  if (!doc.integrity || typeof doc.integrity !== "object") {
    pushError(errors, "integrity", "must be an object");
  } else {
    if (!/^sha256:[0-9a-f]{64}$/.test(doc.integrity.content_hash || "")) {
      pushError(errors, "integrity.content_hash", 'must match "sha256:" + 64 lowercase hex chars');
    }
    if (doc.integrity.turn_count !== (Array.isArray(doc.turns) ? doc.turns.length : -1)) {
      pushError(errors, "integrity.turn_count", "must equal turns.length");
    }
    if (Array.isArray(doc.turns)) {
      const expected = computeContentHash(doc.turns);
      if (doc.integrity.content_hash !== expected) {
        pushError(errors, "integrity.content_hash", "does not match the turns payload");
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
