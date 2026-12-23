"use strict";

// TXT exporter. Input: ailog.schema.v1 only.

import { t } from "../core/i18n.js";
import { trimPreservingBlankLines } from "../core/dom-utils.js";
import { buildEntries, separatorValue } from "./shared.js";

export function renderTxt(doc, options = {}) {
  const transcript = buildEntries(doc, options);
  const header = [transcript.title, ...transcript.headerLines].filter(Boolean).join("\n");
  const entries = transcript.entries.map((entry) => {
    return `${entry.label}:\n${entry.text || t("fallback.noText")}`;
  });

  return trimPreservingBlankLines([
    header,
    entries.join(separatorValue(options))
  ].filter(Boolean).join("\n\n"));
}
