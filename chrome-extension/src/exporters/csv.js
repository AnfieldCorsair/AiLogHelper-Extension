"use strict";

// CSV / TSV exporter. Input: ailog.schema.v1 only.

import { selectTurns } from "./shared.js";

function escapeCsvValue(value, delimiter) {
  const raw = String(value ?? "");
  const normalized = delimiter === "\t" ? raw.replace(/\r?\n/g, "\\n") : raw;
  const needsQuotes =
    normalized.includes('"') ||
    normalized.includes(delimiter) ||
    normalized.includes("\n") ||
    normalized.includes("\r");

  return needsQuotes ? `"${normalized.replace(/"/g, '""')}"` : normalized;
}

/**
 * @param {object} doc ailog.schema.v1
 * @param {{ action?: string|null, delimiter?: string }} [options]
 *        delimiter: "," for CSV (default), "\t" for TSV
 */
export function renderCsv(doc, options = {}) {
  const delimiter = options.delimiter || ",";
  const header = [
    "index",
    "role",
    "side",
    "model_name",
    "variant_index",
    "created_at",
    "text"
  ];

  const rows = [header.join(delimiter)];

  selectTurns(doc, options.action ?? null).forEach((turn) => {
    const row = [
      turn.index,
      turn.role,
      turn.slot === "A" ? "left" : turn.slot === "B" ? "right" : "",
      turn.model_name || "",
      turn.variant_index ?? "",
      turn.created_at || "",
      typeof turn.plain === "string" && turn.plain ? turn.plain : turn.text
    ];

    rows.push(row.map((value) => escapeCsvValue(value, delimiter)).join(delimiter));
  });

  return rows.join("\n");
}
