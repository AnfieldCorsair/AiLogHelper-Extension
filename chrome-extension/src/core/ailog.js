/*
 * AiLogHelper core: builder for `ailog.schema.v1` documents.
 *
 * Exporters and the Analyzer only see this shape; they never touch the DOM.
 *
 * Item shapes that the schema does not define yet (provisional, see README):
 *   turns[].index        1-based, the same as StudioLogHelper's JSON export
 *   turns[].thoughts[]   Markdown strings
 *   turns[].attachments[] { kind, label, name?, id?, url?, mime_type? }
 *   turns[].metrics      { tokens?, thought_tokens?, finish_reason? }
 *   conversation.run_settings { temperature?, top_p?, top_k?, max_output_tokens? }
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  const SCHEMA = "ailog.schema.v1";
  const ROLES = ["user", "model", "system"];
  const MODES = ["direct", "side_by_side", "multi_variant"];
  const CONFIDENCE = ["manual", "high", "medium", "low"];

  class AdapterError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "AdapterError";
      this.code = code;
    }
  }

  function createTurn(fields) {
    return {
      index: 0,
      role: fields.role,
      slot: fields.slot ?? null,
      variant_of: fields.variant_of ?? null,
      variant_index: fields.variant_index ?? 0,
      model_name: fields.model_name ?? null,
      created_at: fields.created_at || null,
      text: fields.text ?? "",
      format: fields.format ?? "markdown",
      thoughts: fields.thoughts ?? [],
      attachments: fields.attachments ?? [],
      metrics: fields.metrics ?? {}
    };
  }

  // Hash of the conversation content only: it must not change between two
  // captures of an unchanged chat. Left out: captured_at, URL, diagnostics and
  // model names (AI Studio only knows the model selected at export time).
  function contentHash(systemInstruction, turns) {
    const canonical = JSON.stringify([
      systemInstruction || "",
      turns.map((turn) => [
        turn.role,
        turn.slot,
        turn.variant_index,
        turn.text,
        turn.thoughts,
        turn.attachments.map((item) => [item.kind, item.id || null, item.name || null])
      ])
    ]);
    return `sha256:${ns.sha256(canonical)}`;
  }

  function buildDocument({ source, conversation = {}, turns = [], diagnostics = {}, now }) {
    const numbered = turns.map((turn, i) => ({ ...createTurn(turn), index: i + 1 }));
    const models = Array.from(
      new Set([...(conversation.models || []), ...numbered.map((turn) => turn.model_name)].filter(Boolean))
    );
    const systemInstruction = conversation.system_instruction || null;
    const hash = contentHash(systemInstruction, numbered);
    const chatId = source.chat_id || `content-${hash.slice("sha256:".length, "sha256:".length + 32)}`;

    return {
      schema: SCHEMA,
      id: `ailog-${ns.sha256(`${source.platform}\n${chatId}\n${hash}`).slice(0, 32)}`,
      source: {
        platform: source.platform,
        url: source.url || null,
        chat_id: chatId,
        captured_at: (now ? new Date(now) : new Date()).toISOString(),
        extractor: source.extractor
      },
      conversation: {
        title: conversation.title || "",
        mode: conversation.mode || "direct",
        mode_confidence: conversation.mode_confidence || "high",
        models,
        system_instruction: systemInstruction,
        run_settings: conversation.run_settings || {},
        tags_hint: conversation.tags_hint || []
      },
      turns: numbered,
      battle: { enabled: false, rounds: [] },
      diagnostics: {
        detection_reason: diagnostics.detection_reason || "",
        warnings: diagnostics.warnings || [],
        stats: {
          turns: numbered.length,
          user_turns: numbered.filter((turn) => turn.role === "user").length,
          model_turns: numbered.filter((turn) => turn.role === "model").length,
          thoughts: numbered.reduce((sum, turn) => sum + turn.thoughts.length, 0),
          attachments: numbered.reduce((sum, turn) => sum + turn.attachments.length, 0),
          ...(diagnostics.stats || {})
        }
      },
      integrity: { content_hash: hash, turn_count: numbered.length }
    };
  }

  // Structural check used by tests; returns a list of problems.
  function validate(doc) {
    const problems = [];
    const need = (ok, message) => {
      if (!ok) {
        problems.push(message);
      }
    };

    need(doc && doc.schema === SCHEMA, "schema must be ailog.schema.v1");
    need(typeof doc?.id === "string" && doc.id.length > 0, "id is required");
    for (const key of ["platform", "url", "chat_id", "captured_at", "extractor"]) {
      need(doc?.source && key in doc.source, `source.${key} is missing`);
    }
    for (const key of ["title", "mode", "mode_confidence", "models", "system_instruction", "run_settings", "tags_hint"]) {
      need(doc?.conversation && key in doc.conversation, `conversation.${key} is missing`);
    }
    need(MODES.includes(doc?.conversation?.mode), "conversation.mode is invalid");
    need(CONFIDENCE.includes(doc?.conversation?.mode_confidence), "conversation.mode_confidence is invalid");
    need(Array.isArray(doc?.turns), "turns must be an array");

    (doc?.turns || []).forEach((turn, i) => {
      for (const key of Object.keys(createTurn({ role: "user" }))) {
        need(key in turn, `turns[${i}].${key} is missing`);
      }
      need(ROLES.includes(turn.role), `turns[${i}].role is invalid`);
      need(turn.index === i + 1, `turns[${i}].index is out of order`);
      need(Array.isArray(turn.thoughts) && turn.thoughts.every((t) => typeof t === "string"), `turns[${i}].thoughts`);
      need(Array.isArray(turn.attachments), `turns[${i}].attachments`);
    });

    need(doc?.battle && Array.isArray(doc.battle.rounds), "battle is missing");
    need(doc?.diagnostics && Array.isArray(doc.diagnostics.warnings), "diagnostics.warnings is missing");
    need(/^sha256:[0-9a-f]{64}$/.test(doc?.integrity?.content_hash || ""), "integrity.content_hash");
    need(doc?.integrity?.turn_count === doc?.turns?.length, "integrity.turn_count");
    return problems;
  }

  // "name@version" for source.extractor.
  function extractorId(name) {
    let version = "dev";
    try {
      version = root.chrome?.runtime?.getManifest?.().version || version;
    } catch {
      // The extension context can be gone after a reload; keep "dev".
    }
    return `${name}@${version}`;
  }

  function filenameFor(title) {
    const safe = String(title || "")
      .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/^[.\s]+|[.\s]+$/g, "")
      .slice(0, 100)
      .trim();
    return `${safe || "chat"}.ailog.json`;
  }

  ns.ailog = { SCHEMA, AdapterError, createTurn, buildDocument, validate, filenameFor, contentHash, extractorId };
})(globalThis);
