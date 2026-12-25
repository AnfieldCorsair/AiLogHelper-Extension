"use strict";

// Exporter unit tests. Every exporter consumes ailog.schema.v1 only —
// these tests feed documents produced by the arena adapter and assert the
// rendered output, selection matrix, separators and XSS hardening.

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  loadExtension,
  extract,
  plain,
  page,
  modeSelector,
  USER_ITEM,
  assistantItem,
  carouselItem,
  slide,
  directTwoAnswersPage,
  sideBySidePage
} = require("./fixtures.js");

function render(harness, name, doc, options) {
  return harness.internals[name](doc, options);
}

test("txt exporter renders the full transcript with labels", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const txt = render(harness, "renderTxt", doc, {
    action: "direct-full",
    naming: "generic",
    includeSeparators: true,
    separatorStyle: "line"
  });

  assert.match(txt, /^Arena Direct Chat/);
  assert.match(txt, /User:\nExplain closures/);
  assert.match(txt, /AI \(option 1 of 2\):\nFirst candidate answer/);
  assert.match(txt, /AI \(option 2 of 2\):\nSecond candidate answer/);
  assert.match(txt, /\n{4}/, "normal spacing is three blank lines");
});

test("txt separator styles: blank / wide / custom / off", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const base = { action: "direct-full", naming: "generic" };

  const wide = render(harness, "renderTxt", doc, {
    ...base,
    includeSeparators: true,
    separatorStyle: "wide"
  });
  assert.match(wide, /\n{9}/, "wide spacing produces eight blank lines");

  const blank = render(harness, "renderTxt", doc, {
    ...base,
    includeSeparators: true,
    separatorStyle: "blank"
  });
  assert.ok(!/\n{4}/.test(blank), "blank style uses exactly one empty line");

  const custom = render(harness, "renderTxt", doc, {
    ...base,
    includeSeparators: true,
    separatorStyle: "custom",
    customSeparator: "==="
  });
  assert.match(custom, /\n\n===\n\n/);

  const off = render(harness, "renderTxt", doc, {
    ...base,
    includeSeparators: false
  });
  assert.ok(!/\n{4}/.test(off), "disabled separators collapse to single blank lines");
});

test("txt selection: user-only drops model answers", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const txt = render(harness, "renderTxt", doc, {
    action: "direct-user-only",
    naming: "generic",
    includeSeparators: true,
    separatorStyle: "line"
  });

  assert.match(txt, /Explain closures/);
  assert.doesNotMatch(txt, /First candidate answer/);
  assert.doesNotMatch(txt, /Second candidate answer/);
});

test("battle selection keeps only the requested side", () => {
  const harness = loadExtension(sideBySidePage);
  const { doc } = extract(harness);

  const leftOnly = render(harness, "renderTxt", doc, {
    action: "battle-left-only",
    naming: "side",
    includeSeparators: true,
    separatorStyle: "line"
  });
  assert.match(leftOnly, /Left answer/);
  assert.doesNotMatch(leftOnly, /Right answer/);
  assert.doesNotMatch(leftOnly, /Explain closures/, "left-only excludes the user prompt");

  const leftChat = render(harness, "renderTxt", doc, {
    action: "battle-left-chat",
    naming: "side",
    includeSeparators: true,
    separatorStyle: "line"
  });
  assert.match(leftChat, /Explain closures/);
  assert.match(leftChat, /Left answer/);
  assert.doesNotMatch(leftChat, /Right answer/);

  const full = render(harness, "renderTxt", doc, {
    action: "battle-full",
    naming: "side",
    includeSeparators: true,
    separatorStyle: "line"
  });
  assert.match(full, /Left answer/);
  assert.match(full, /Right answer/);
});

test("unknown action on a battle document raises emptySelection", () => {
  const harness = loadExtension(sideBySidePage);
  const { doc } = extract(harness);

  assert.throws(
    () => render(harness, "renderTxt", doc, { action: "direct-full", naming: "generic" }),
    /Nothing matched|не содержит/i
  );
});

test("markdown exporter produces headings, quotes and variant labels", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const md = render(harness, "renderMarkdown", doc, {
    action: "direct-full",
    naming: "generic",
    includeSeparators: true,
    separatorStyle: "line"
  });

  assert.match(md, /^# Arena Direct Chat/);
  assert.match(md, /## User/);
  assert.match(md, /## AI \(option 1 of 2\)/);
  assert.match(md, /First candidate answer/);
});

test("markdown numbering renumbers the selection", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const md = render(harness, "renderMarkdown", doc, {
    action: "direct-full",
    naming: "numbered",
    includeSeparators: true,
    separatorStyle: "line"
  });

  assert.match(md, /## #1/);
  assert.match(md, /## #3 \(option 2 of 2\)/);
});

test("header naming puts model names into the header lines", () => {
  const harness = loadExtension(sideBySidePage);
  const { doc } = extract(harness);
  const txt = render(harness, "renderTxt", doc, {
    action: "battle-full",
    naming: "header",
    includeSeparators: true,
    separatorStyle: "line"
  });

  assert.match(txt, /Left model: Model A/);
  assert.match(txt, /Right model: Model B/);
  assert.match(txt, /Left model:\nLeft answer/, "labels collapse to side names with header naming");
});

test("html export escapes labels and model metadata", () => {
  const harness = loadExtension(
    page({
      header: modeSelector("Direct chat"),
      timelineItems: USER_ITEM + assistantItem("AT&T", "Answer mentioning AT&T")
    })
  );
  const { doc } = extract(harness);
  const html = render(harness, "renderHtml", doc, { action: "direct-full", naming: "generic" });

  assert.match(html, /AT&amp;T/, "raw ampersands are escaped");
  assert.doesNotMatch(html, /<strong>[^<]*AT&T/, "unescaped & must not appear inside labels");
  assert.match(html, /<!doctype html>/i);
});

test("html export strips scripts and inline handlers at extraction time", () => {
  const harness = loadExtension(
    page({
      header: modeSelector("Direct chat"),
      timelineItems:
        USER_ITEM +
        assistantItem(
          "gpt-5",
          '<script>alert("xss")</script><a href="javascript:alert(2)" onclick="alert(3)">risky link</a>Safe tail'
        )
    })
  );

  const { doc } = extract(harness);
  const turn = doc.turns[1];
  assert.doesNotMatch(turn.html || "", /<script/i);
  assert.doesNotMatch(turn.html || "", /onclick/i);
  assert.doesNotMatch(turn.html || "", /javascript:/i);
  assert.doesNotMatch(turn.text || "", /alert/);

  const html = render(harness, "renderHtml", doc, { action: "direct-full", naming: "generic" });
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /onclick/i);
  assert.match(html, /risky link/);
  assert.match(html, /Safe tail/);
});

test("csv exporter quotes commas and exposes schema columns", () => {
  const harness = loadExtension(
    page({
      header: modeSelector("Direct chat"),
      timelineItems: USER_ITEM + assistantItem("gpt-5", "Alpha, beta")
    })
  );
  const { doc } = extract(harness);
  const csv = render(harness, "renderCsv", doc, { action: "direct-full" });

  const lines = csv.split("\n");
  assert.equal(lines[0], "index,role,side,model_name,variant_index,created_at,text");
  assert.ok(lines.some((line) => line.includes('"Alpha, beta"')), "comma text is quoted");
  assert.ok(lines.some((line) => line.startsWith("0,user,")));
  assert.ok(lines.some((line) => line.includes(",gpt-5,")));
});

test("tsv exporter uses tab delimiters", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const tsv = render(harness, "renderCsv", doc, { action: "direct-full", delimiter: "\t" });

  const header = tsv.split("\n")[0];
  assert.equal(header, "index\trole\tside\tmodel_name\tvariant_index\tcreated_at\ttext");
});

test("json exporter emits the full validated document", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);
  const json = render(harness, "renderJson", doc);

  const parsed = JSON.parse(json);
  assert.equal(parsed.schema, "ailog.schema.v1");
  assert.equal(parsed.turns.length, doc.turns.length, "json export ignores selection");
  assert.equal(harness.internals.schema.validateAiLog(parsed).errors.length, 0);
});

test("jsonl exporter emits exactly one line", () => {
  const harness = loadExtension(sideBySidePage);
  const { doc } = extract(harness);
  const jsonl = render(harness, "renderJsonl", doc);

  assert.equal(jsonl.split("\n").length, 1);
  const parsed = JSON.parse(jsonl);
  assert.equal(parsed.id, doc.id);
  assert.equal(parsed.battle.enabled, true);
});

test("exporters share the legacy action ids", () => {
  const harness = loadExtension(directTwoAnswersPage);
  const { doc } = extract(harness);

  // direct-full on a direct document behaves like "full" and never throws.
  const txt = render(harness, "renderTxt", doc, {
    action: "direct-full",
    naming: "generic",
    includeSeparators: true,
    separatorStyle: "line"
  });
  assert.match(txt, /Explain closures/);
  assert.match(txt, /First candidate answer/);
});
