"use strict";

// JSONL exporter: one complete ailog.schema.v1 document per line, so the
// analyzer can stream files line by line.

export function renderJsonl(doc) {
  return JSON.stringify(doc);
}
