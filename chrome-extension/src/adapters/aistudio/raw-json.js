/*
 * aistudio: raw AI Studio chat file (the JSON that Google Drive stores) ->
 * turns for ailog.schema.v1. Pure data, no DOM.
 *
 * Follows StudioLogHelper's json_parser.py (thought chunks are kept apart,
 * consecutive user chunks are one prompt, systemInstruction parts are joined
 * with ""). Difference: consecutive model chunks of one response (code, code
 * result, text) become ONE model turn, and code execution is not dropped.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  const ROLE_ALIASES = { user: "user", human: "user", model: "model", assistant: "model", bot: "model", gemini: "model", system: "system" };
  const HISTORY_KEYS = ["history", "contents", "chunks", "messages"];

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function findChunks(data) {
    if (Array.isArray(data?.chunkedPrompt?.chunks)) {
      return { chunks: data.chunkedPrompt.chunks, path: "chunkedPrompt.chunks" };
    }
    // Older saves. Without runSettings a `messages` array is more likely some
    // other product's export, so it is not treated as AI Studio.
    if (isObject(data?.runSettings)) {
      const key = HISTORY_KEYS.find((name) => Array.isArray(data[name]));
      if (key) {
        return { chunks: data[key], path: key };
      }
    }
    return null;
  }

  function detectRaw(data) {
    if (!isObject(data)) {
      return { matched: false, confidence: "low", reason: "root-is-not-an-object" };
    }
    const found = findChunks(data);
    if (!found) {
      return { matched: false, confidence: "low", reason: "no-chunkedPrompt" };
    }
    return {
      matched: true,
      confidence: found.path === "chunkedPrompt.chunks" ? "high" : "medium",
      reason: found.path
    };
  }

  function readSystemInstruction(value) {
    if (typeof value === "string") {
      return value.trim() || null;
    }
    if (!isObject(value)) {
      return null;
    }
    const text =
      value.text ||
      (Array.isArray(value.parts) ? value.parts.map((part) => (isObject(part) && part.text) || "").join("") : "");
    return typeof text === "string" && text.trim() ? text.trim() : null;
  }

  function readModelName(runSettings) {
    const model = runSettings?.model;
    return typeof model === "string" && model ? model.split("/").pop() : null;
  }

  function readRunSettings(runSettings) {
    const names = { temperature: "temperature", topP: "top_p", topK: "top_k", maxOutputTokens: "max_output_tokens" };
    const result = {};
    for (const [source, target] of Object.entries(names)) {
      if (typeof runSettings?.[source] === "number") {
        result[target] = runSettings[source];
      }
    }
    return result;
  }

  function codeBlock(code, language) {
    return ns.markdown.fence(String(code).replace(/\r\n?/g, "\n").replace(/\n+$/, ""), language);
  }

  function isAttachmentKey(key) {
    return key.startsWith("drive") || key === "youtubeVideo" || key.startsWith("inline") || key === "fileData";
  }

  function attachmentUrl(kind, id) {
    const safe = encodeURIComponent(id);
    return kind === "youtubeVideo"
      ? `https://www.youtube.com/watch?v=${safe}`
      : `https://drive.google.com/file/d/${safe}/view`;
  }

  // Code execution and attachments can sit on the chunk or on one of its parts.
  function readSpecial(node, out, context) {
    if (node.executableCode?.code) {
      const language = String(node.executableCode.language || "").toLowerCase();
      out.answer.push(codeBlock(node.executableCode.code, language === "language_unspecified" ? "" : language));
    }
    const result = node.codeExecutionResult;
    if (result?.output) {
      if (result.outcome && result.outcome !== "OUTCOME_OK") {
        context.stats.failed_code_executions += 1;
      }
      out.answer.push(codeBlock(result.output, "output"));
    }

    for (const [key, value] of Object.entries(node)) {
      if (!isAttachmentKey(key) || !isObject(value)) {
        continue;
      }
      context.media += 1;
      // Inline base64 data is deliberately not copied into the export.
      const attachment = { kind: key, label: `Медиа ${context.media}` };
      if (typeof value.id === "string" && value.id) {
        attachment.id = value.id;
        attachment.url = attachmentUrl(key, value.id);
      }
      if (typeof value.mimeType === "string") {
        attachment.mime_type = value.mimeType;
      }
      out.attachments.push(attachment);
      out.answer.push(`[Медиа ${context.media}]`);
    }
  }

  // AI Studio often stores the same thing twice: on the chunk and again in its
  // parts. Each piece must be read only once.
  function readChunk(chunk, isThought, context) {
    const out = { answer: [], thoughts: [], attachments: [] };
    const parts = Array.isArray(chunk.parts) ? chunk.parts.filter(isObject) : [];
    const textOf = (part) => (typeof part.text === "string" ? part.text : "");
    const text = typeof chunk.text === "string" ? chunk.text : "";
    const own = Object.fromEntries(Object.entries(chunk).filter(([key]) => !parts.some((part) => key in part)));

    if (isThought) {
      const extra = { answer: [], thoughts: [], attachments: out.attachments };
      parts.forEach((part) => readSpecial(part, extra, context));
      readSpecial(own, extra, context);
      const thought = [text || parts.map(textOf).join(""), ...extra.answer].filter((item) => item.trim()).join("\n\n");
      if (thought) {
        out.thoughts.push(thought);
      }
      return out;
    }

    const rich = parts.some(
      (part) =>
        part.thought || part.executableCode || part.codeExecutionResult || Object.keys(part).some(isAttachmentKey)
    );
    if (rich) {
      let run = "";
      const flush = () => {
        if (run.trim()) {
          out.answer.push(run);
        }
        run = "";
      };
      const thoughtText = parts.filter((part) => part.thought).map(textOf).join("");
      if (text && text !== thoughtText && !parts.some((part) => textOf(part) && !part.thought)) {
        out.answer.push(text);
      }
      for (const part of parts) {
        if (part.thought) {
          if (textOf(part).trim()) {
            out.thoughts.push(part.text);
          }
        } else if (textOf(part)) {
          run += part.text;
        } else {
          flush();
          readSpecial(part, out, context);
        }
      }
      flush();
    } else {
      const joined = text || parts.map(textOf).join("");
      if (joined.trim()) {
        out.answer.push(joined);
      }
    }

    if (chunk.isJson === true) {
      out.answer = out.answer.map((segment) => codeBlock(segment, "json"));
    }
    readSpecial(own, out, context);
    return out;
  }

  function newGroup(role) {
    return { role, segments: [], thoughts: [], attachments: [], answered: false, createdAt: null, thoughtAt: null, tokens: 0, thoughtTokens: 0, finish: null };
  }

  function toTurn(group, modelName) {
    const metrics = {};
    if (group.tokens) {
      metrics.tokens = group.tokens;
    }
    if (group.thoughtTokens) {
      metrics.thought_tokens = group.thoughtTokens;
    }
    if (group.finish) {
      metrics.finish_reason = group.finish;
    }
    return {
      role: group.role,
      text: group.segments.join(group.role === "user" ? "\n" : "\n\n"),
      thoughts: group.thoughts,
      attachments: group.attachments,
      model_name: group.role === "model" ? modelName : null,
      created_at: group.createdAt || group.thoughtAt,
      format: "markdown",
      metrics
    };
  }

  function parseRaw(data) {
    const found = findChunks(data);
    if (!found) {
      throw new ns.ailog.AdapterError(
        "NOT_AI_STUDIO",
        "Это не файл чата AI Studio: в нём нет chunkedPrompt.chunks."
      );
    }

    const modelName = readModelName(data.runSettings);
    const turns = [];
    const warnings = [];
    const context = {
      media: 0,
      stats: { chunks: found.chunks.length, failed_code_executions: 0, generation_errors: 0, grounded_chunks: 0, unknown_roles: 0 }
    };
    let group = null;

    const flush = () => {
      if (group && (group.segments.length || group.thoughts.length || group.attachments.length || group.failed)) {
        turns.push(toTurn(group, modelName));
      }
      group = null;
    };

    found.chunks.forEach((chunk, i) => {
      if (!isObject(chunk)) {
        warnings.push(`Фрагмент №${i + 1} не является объектом и пропущен.`);
        return;
      }

      let role = ROLE_ALIASES[String(chunk.role || "").toLowerCase()];
      if (!role) {
        role = "user";
        context.stats.unknown_roles += 1;
      }
      const isThought = role === "model" && Boolean(chunk.isThought || chunk.thought === true);
      const content = readChunk(chunk, isThought, context);
      const tokens = Number.isInteger(chunk.tokenCount) ? chunk.tokenCount : 0;

      if (group && group.role !== role) {
        flush();
      }
      group = group || newGroup(role);
      group.attachments.push(...content.attachments);
      group.thoughts.push(...content.thoughts);

      if (isThought) {
        group.thoughtTokens += tokens;
        group.thoughtAt = group.thoughtAt || chunk.createTime || null;
      } else {
        group.segments.push(...content.answer);
        group.tokens += tokens;
        group.createdAt = group.createdAt || chunk.createTime || null;
        group.answered = group.answered || content.answer.length > 0;
      }

      if (chunk.errorMessage) {
        context.stats.generation_errors += 1;
        group.failed = true;
      }
      if (chunk.grounding?.groundingSources?.length) {
        context.stats.grounded_chunks += 1;
      }
      // finishReason marks the last chunk of one response.
      if (role === "model" && !isThought && chunk.finishReason) {
        group.finish = String(chunk.finishReason);
        flush();
      }
    });

    if (group?.role === "model" && !group.answered && group.thoughts.length) {
      warnings.push("Лог заканчивается рассуждениями без ответа модели.");
    }
    flush();

    if (context.stats.generation_errors) {
      warnings.push(`Ответов с ошибкой генерации: ${context.stats.generation_errors}.`);
    }
    if (context.stats.unknown_roles) {
      warnings.push(`Фрагментов с неизвестной ролью (считаются запросами): ${context.stats.unknown_roles}.`);
    }
    if (context.stats.grounded_chunks) {
      warnings.push(`Ссылки поискового grounding не переносятся (фрагментов: ${context.stats.grounded_chunks}).`);
    }

    return {
      path: found.path,
      modelName,
      systemInstruction: readSystemInstruction(data.systemInstruction),
      runSettings: readRunSettings(data.runSettings),
      turns,
      warnings,
      stats: context.stats
    };
  }

  // The file carries no chat ID. Derive one from the first prompt so that a
  // continued chat keeps the same ID (the Analyzer versions by platform+chat_id).
  function deriveChatId(turns) {
    const first = turns[0];
    const seed = [first.created_at, first.text, first.attachments.map((item) => item.id || item.kind)];
    if (!first.created_at) {
      seed.push(turns[1]?.text || "");
    }
    return `file-${ns.sha256(JSON.stringify(seed)).slice(0, 32)}`;
  }

  function convert(text, { fileName = "", now } = {}) {
    let data;
    try {
      data = JSON.parse(String(text).replace(/^\uFEFF/, ""));
    } catch {
      throw new ns.ailog.AdapterError(
        "NOT_JSON",
        "Файл не является JSON. Нужен файл чата AI Studio, скачанный с Google Диска."
      );
    }

    const parsed = parseRaw(data);
    if (!parsed.turns.length) {
      throw new ns.ailog.AdapterError("EMPTY", "В файле чата нет сообщений.");
    }

    return ns.ailog.buildDocument({
      source: {
        platform: "aistudio",
        url: null,
        chat_id: deriveChatId(parsed.turns),
        extractor: ns.ailog.extractorId("aistudio-raw-json")
      },
      conversation: {
        // Drive names the file after the chat; only known extensions are cut.
        title: fileName.replace(/\.(json|txt)$/i, ""),
        models: parsed.modelName ? [parsed.modelName] : [],
        system_instruction: parsed.systemInstruction,
        run_settings: parsed.runSettings
      },
      turns: parsed.turns,
      diagnostics: {
        detection_reason: `raw-json:${parsed.path}`,
        warnings: parsed.warnings,
        stats: parsed.stats
      },
      now
    });
  }

  ns.aistudioRaw = { detectRaw, parseRaw, convert };
})(globalThis);
