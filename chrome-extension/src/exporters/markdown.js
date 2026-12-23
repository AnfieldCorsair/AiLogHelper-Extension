"use strict";

// Markdown exporter. Input: ailog.schema.v1 only.

import { trimPreservingBlankLines } from "../core/dom-utils.js";
import { buildEntries, separatorValue } from "./shared.js";

export function renderMarkdown(doc, options = {}) {
  const transcript = buildEntries(doc, options);
  const header = [`# ${transcript.title}`];

  if (transcript.headerLines.length) {
    header.push("");
    transcript.headerLines.forEach((line) => {
      header.push(`> ${line}`);
    });
  }

  const entries = transcript.entries.map((entry) => {
    return [
      `## ${entry.label}`,
      "",
      entry.markdown || entry.text
    ].join("\n");
  });

  return trimPreservingBlankLines([
    header.join("\n"),
    entries.join(separatorValue(options))
  ].filter(Boolean).join("\n\n"));
}
