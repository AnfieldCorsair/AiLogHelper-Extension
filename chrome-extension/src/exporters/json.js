"use strict";

// Canonical .ailog.json exporter. Always serializes the FULL document —
// selection does not apply to the wire format.

export function renderJson(doc, options = {}) {
  const indent = typeof options.indent === "number" ? options.indent : 2;
  return JSON.stringify(doc, null, indent);
}
