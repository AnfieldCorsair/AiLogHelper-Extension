"use strict";

// HTML exporter. Input: ailog.schema.v1 only. Labels, titles and plain-text
// bodies are escaped (XSS-safe); message bodies use the sanitized HTML stored
// at extraction time (scripts/styles/event handlers already stripped).

import { t } from "../core/i18n.js";
import { buildEntries } from "./shared.js";

export function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function textToHtml(value) {
  return escapeHtml(value).replace(/\n/g, "<br>");
}

function groupEntriesForHtml(entries) {
  const groups = [];
  let current = null;

  entries.forEach((entry) => {
    if (entry.role === "user") {
      current = {
        user: entry,
        assistants: []
      };
      groups.push(current);
      return;
    }

    if (!current) {
      current = {
        user: null,
        assistants: []
      };
      groups.push(current);
    }

    current.assistants.push(entry);
  });

  return groups;
}

function renderHtmlEntry(entry, className) {
  const body = entry.html || textToHtml(entry.text || t("fallback.noText"));
  const modelMeta = entry.modelName && entry.modelName !== entry.label
    ? `<span>${escapeHtml(entry.modelName)}</span>`
    : "";

  return [
    `<article class="${className}">`,
    `<header><strong>${escapeHtml(entry.label)}</strong>${modelMeta}</header>`,
    `<div class="message-body">${body}</div>`,
    "</article>"
  ].join("");
}

export function renderHtml(doc, options = {}) {
  const transcript = buildEntries(doc, options);
  const groups = groupEntriesForHtml(transcript.entries);
  const header = transcript.headerLines
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");

  const body = groups.map((group) => {
    const user = group.user ? renderHtmlEntry(group.user, "message user-message") : "";
    const left = group.assistants.find((entry) => entry.side === "left");
    const right = group.assistants.find((entry) => entry.side === "right");
    const otherAssistants = group.assistants.filter((entry) => !entry.side);
    const assistantHtml = [];

    if (left || right) {
      assistantHtml.push('<div class="battle-grid">');
      if (left) {
        assistantHtml.push(renderHtmlEntry(left, "message assistant-message left-message"));
      }
      if (right) {
        assistantHtml.push(renderHtmlEntry(right, "message assistant-message right-message"));
      }
      assistantHtml.push("</div>");
    }

    otherAssistants.forEach((entry) => {
      assistantHtml.push(renderHtmlEntry(entry, "message assistant-message"));
    });

    return `<section class="round">${user}${assistantHtml.join("")}</section>`;
  }).join("");

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(transcript.title)}</title>`,
    "<style>",
    "body{margin:0;background:#f6f7f9;color:#16181d;font:15px/1.55 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}",
    "main{max-width:1120px;margin:0 auto;padding:32px 20px 48px}",
    "h1{font-size:28px;line-height:1.2;margin:0 0 12px}",
    ".meta{color:#5b6472;margin:0 0 24px}",
    ".round{margin:0 0 22px}",
    ".message{background:#fff;border:1px solid #d9dee7;border-radius:8px;padding:14px 16px;box-shadow:0 1px 2px rgba(16,24,40,.04)}",
    ".message+ .message,.battle-grid{margin-top:12px}",
    ".message header{display:flex;justify-content:space-between;gap:12px;margin-bottom:8px;color:#334155;font-size:13px}",
    ".message header span{color:#64748b;text-align:right}",
    ".user-message{border-left:4px solid #2563eb}",
    ".assistant-message{border-left:4px solid #64748b}",
    ".left-message{border-left-color:#16a34a}",
    ".right-message{border-left-color:#dc2626}",
    ".battle-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
    ".message-body{overflow-wrap:anywhere}",
    ".message-body pre{white-space:pre-wrap;background:#111827;color:#f8fafc;padding:12px;border-radius:6px;overflow:auto}",
    ".message-body code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}",
    ".arena-exporter-media-placeholder{display:inline-block;color:#64748b;font-style:italic}",
    "@media(max-width:760px){.battle-grid{grid-template-columns:1fr}main{padding:20px 12px}}",
    "</style>",
    "</head>",
    "<body>",
    "<main>",
    `<h1>${escapeHtml(transcript.title)}</h1>`,
    header ? `<div class="meta">${header}</div>` : "",
    body,
    "</main>",
    "</body>",
    "</html>"
  ].join("");
}
