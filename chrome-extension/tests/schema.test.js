"use strict";

// Unit tests for the ailog.schema.v1 contract: builder, validator, sha256
// content hash and the arena adapter's extract() output.

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
  loadExtension,
  extract,
  detect,
  plain,
  directSinglePage,
  directTwoAnswersPage,
  sideBySidePage
} = require("./fixtures.js");

test("sha256Hex matches Node's crypto implementation", () => {
  const harness = loadExtension(directSinglePage);
  const { sha256Hex } = harness.internals.schema;

  ["", "abc", "ailog.schema.v1", "ё, Chinese 文字, 🚀"].forEach((input) => {
    const expected = crypto.createHash("sha256").update(input, "utf8").digest("hex");
    assert.equal(sha256Hex(input), expected, `hash mismatch for ${JSON.stringify(input)}`);
  });
});

test("buildAiLog produces a document that passes validateAiLog", () => {
  const harness = loadExtension(directSinglePage);
  const { buildAiLog, validateAiLog } = harness.internals.schema;

  const doc = buildAiLog({
    id: "ailog_test",
    source: {
      platform: "arena",
      url: "https://arena.ai/chat/x",
      chat_id: "x",
      captured_at: "2026-12-22T00:00:00.000Z",
      extractor: "unit-test"
    },
    conversation: {
      title: "t",
      mode: "direct",
      mode_confidence: "high",
      models: ["gpt-5"]
    },
    turns: [
      {
        index: 0,
        role: "user",
        slot: null,
        variant_of: null,
        variant_index: null,
        model_name: null,
        created_at: null,
        text: "hi",
        format: "plain",
        thoughts: [],
        attachments: [],
        metrics: null
      }
    ],
    battle: { enabled: false, rounds: [] },
    diagnostics: { detection_reason: "no-carousel", warnings: [], stats: {} }
  });

  const result = validateAiLog(doc);
  assert.equal(result.errors.length, 0, result.errors.join("; "));
  assert.equal(result.ok, true);
  assert.equal(doc.integrity.turn_count, 1);
  assert.match(doc.integrity.content_hash, /^sha256:[0-9a-f]{64}$/);
});

test("validateAiLog rejects broken documents with path-addressed errors", () => {
  const harness = loadExtension(directSinglePage);
  const { buildAiLog, validateAiLog } = harness.internals.schema;

  const base = {
    id: "x",
    source: {
      platform: "arena",
      url: "u",
      chat_id: null,
      captured_at: "2026-12-22T00:00:00.000Z",
      extractor: "t"
    },
    conversation: { title: "", mode: "direct", models: [] },
    turns: [],
    battle: { enabled: false, rounds: [] },
    diagnostics: { detection_reason: "", warnings: [], stats: {} }
  };

  const wrongSchema = { ...base, schema: "ailog.schema.v0" };
  const badSchemaResult = validateAiLog(wrongSchema);
  assert.equal(badSchemaResult.ok, false);
  assert.ok(badSchemaResult.errors.some((error) => error.startsWith("schema:")));

  const wrongMode = { ...base, schema: "ailog.schema.v1", conversation: { ...base.conversation, mode: "battle" } };
  const modeResult = validateAiLog(wrongMode);
  assert.equal(modeResult.ok, false);
  assert.ok(modeResult.errors.some((error) => error.startsWith("conversation.mode:")));

  const tampered = buildAiLog(base);
  tampered.turns.push({
    index: 0,
    role: "user",
    slot: null,
    variant_of: null,
    variant_index: null,
    model_name: null,
    created_at: null,
    text: "smuggled",
    format: "plain",
    thoughts: [],
    attachments: [],
    metrics: null
  });
  const tamperResult = validateAiLog(tampered);
  assert.equal(tamperResult.ok, false);
  assert.ok(tamperResult.errors.some((error) => error.includes("integrity")));
});

test("extract of a direct chat builds a valid ailog.schema.v1", () => {
  const harness = loadExtension(directSinglePage);
  const { doc, diagnostics } = extract(harness);
  const { validateAiLog } = harness.internals.schema;

  const result = validateAiLog(doc);
  assert.equal(result.errors.length, 0, result.errors.join("; "));
  assert.equal(doc.schema, "ailog.schema.v1");
  assert.equal(doc.source.platform, "arena");
  assert.equal(doc.source.url, "https://arena.ai/chat/test-chat");
  assert.equal(doc.source.chat_id, "test-chat");
  assert.equal(doc.source.extractor, "ailog-helper-extension/1.2.0");
  assert.ok(!Number.isNaN(Date.parse(doc.source.captured_at)), "captured_at is ISO");
  assert.equal(doc.conversation.mode, "direct");
  assert.equal(doc.conversation.mode_confidence, "high");
  assert.deepEqual(plain(doc.conversation.models), ["gpt-5"]);
  assert.equal(doc.battle.enabled, false);
  assert.equal(doc.diagnostics.detection_reason, "mode-selector-label");
  assert.equal(diagnostics.rescueApplied, false);

  assert.equal(doc.turns.length, 2);
  assert.equal(doc.turns[0].role, "user");
  assert.equal(doc.turns[1].role, "model");
  assert.equal(doc.turns[1].model_name, "gpt-5");
  assert.equal(doc.turns[1].thoughts.length, 0, "arena exposes no thoughts in the DOM");
});

test("extract marks answer variants with variant_index and variant_of", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const { validateAiLog } = harness.internals.schema;

  assert.equal(validateAiLog(doc).errors.length, 0);
  assert.equal(doc.turns.length, 3);

  const first = doc.turns[1];
  const second = doc.turns[2];
  assert.equal(first.variant_index, 1);
  assert.equal(second.variant_index, 2);
  assert.equal(first.variant_of, 1, "first variant anchors the group at its own index");
  assert.equal(second.variant_of, 1, "both variants share the same group anchor");
  assert.equal(doc.turns[0].variant_index, null);
});

test("extract of a side-by-side chat maps to side_by_side with A/B slots", () => {
  const harness = loadExtension(sideBySidePage);
  const { doc } = extract(harness);
  const { validateAiLog } = harness.internals.schema;

  assert.equal(validateAiLog(doc).errors.length, 0);
  assert.equal(doc.conversation.mode, "side_by_side");
  assert.equal(doc.battle.enabled, true);
  assert.deepEqual(plain(doc.conversation.models), ["Model A", "Model B"]);

  assert.equal(doc.battle.rounds.length, 1);
  const round = doc.battle.rounds[0];
  assert.equal(doc.turns[round.user].role, "user");
  assert.equal(doc.turns[round.left].slot, "A");
  assert.equal(doc.turns[round.right].slot, "B");
  assert.equal(doc.turns[round.left].model_name, "Model A");
  assert.equal(doc.turns[round.right].model_name, "Model B");
});

test("content hash is stable across re-extracts of the same chat", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const first = extract(harness).doc;
  const second = extract(harness).doc;

  assert.equal(first.integrity.content_hash, second.integrity.content_hash, "hash covers only turns");
  assert.equal(first.id, second.id, "id derives from platform + chat identity");
  assert.notEqual(first.source.captured_at, undefined);
});

test("diagnostics inside the document never contain chat text", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);

  const diagnosticsJson = JSON.stringify(doc.diagnostics);
  assert.doesNotMatch(diagnosticsJson, /Explain closures/);
  assert.doesNotMatch(diagnosticsJson, /First candidate answer/);
  assert.doesNotMatch(diagnosticsJson, /Second candidate answer/);
  assert.ok(doc.diagnostics.warnings.every((warning) => typeof warning === "string"));
  assert.equal(typeof doc.diagnostics.stats.turnCount, "number");
});

test("adapter.detect follows the PlatformAdapter contract", () => {
  const directHarness = loadExtension(directTwoAnswersPage);
  const directResult = directHarness.internals.adapter.detect(directHarness.document);
  assert.equal(directResult.matched, true);
  assert.equal(directResult.mode, "direct");
  assert.ok(["none", "low", "high"].includes(directResult.confidence));
  assert.equal(typeof directResult.reason, "string");

  const battleHarness = loadExtension(sideBySidePage);
  const battleResult = battleHarness.internals.adapter.detect(battleHarness.document);
  assert.equal(battleResult.mode, "side_by_side");
  assert.equal(battleResult.confidence, "high");

  const emptyHarness = loadExtension("<main><h1>no chat</h1></main>");
  const emptyResult = emptyHarness.internals.adapter.detect(emptyHarness.document);
  assert.equal(emptyResult.matched, false);
  assert.equal(emptyResult.confidence, "none");
});

test("adapter.detect confidence maps the internal scale to none|low|high", () => {
  const harness = loadExtension(`
    <main><div id="chat-area">
      <ol><li><div aria-roledescription="carousel">
        <div aria-roledescription="slide"><div class="prose"><p>One</p></div></div>
        <div aria-roledescription="slide"><div class="prose"><p>Two</p></div></div>
      </div></li></ol>
      <form><textarea name="message"></textarea><div class="flex justify-between gap-4"><span>x</span></div></form>
    </div></main>`);

  // No mode label, generic-looking slides -> low-confidence ambiguous carousel.
  const detection = detect(harness);
  assert.equal(detection.confidence, "low");

  const contract = harness.internals.adapter.detect(harness.document);
  assert.equal(contract.confidence, "low");
  assert.equal(contract.mode, "direct");
});

test("adapter.getDiagnostics returns counters without chat text", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const diagnostics = harness.internals.adapter.getDiagnostics(harness.document);

  assert.equal(diagnostics.selectors["chat-area"], true);
  assert.ok(diagnostics.counters.timelineItems >= 2);
  assert.ok(diagnostics.counters.carousels >= 1);

  const json = JSON.stringify(diagnostics);
  assert.doesNotMatch(json, /Explain closures/);
  assert.doesNotMatch(json, /candidate answer/);
});

test("getCapabilities advertises what arena actually supports", () => {
  const harness = loadExtension(directSinglePage);
  assert.deepEqual(plain(harness.internals.adapter.getCapabilities()), {
    thoughts: false,
    sideBySide: true,
    variants: true,
    runSettings: false,
    attachments: true,
    rangeSelection: false
  });
});
