"use strict";

// Text and DOM helpers shared by the adapter layer. The pure text functions
// (normalizeBreaks, trimPreservingBlankLines, cleanModelName, slugify) are
// also used by exporters; the DOM functions are only called from adapters and
// the content entry point.

// --- pure text helpers -----------------------------------------------------

export function normalizeBreaks(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function trimPreservingBlankLines(value) {
  return String(value || "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function cleanModelName(name, fallback) {
  const value = normalizeBreaks(name || "")
    .replace(/^message from\s+/i, "")
    .replace(/^response provided by\s+/i, "")
    .trim();

  return value || fallback || "AI";
}

export function slugify(value) {
  return normalizeBreaks(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

// --- DOM helpers -----------------------------------------------------------

const HIDDEN_UI_ROOT = "#arena-exporter-root";

const EXCLUDED_ANCESTORS =
  '[hidden], [aria-hidden="true"], template, [role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [data-radix-popper-content-wrapper]';

export function isRenderedNode(node) {
  if (!(node instanceof HTMLElement)) {
    return false;
  }

  if (node.closest(HIDDEN_UI_ROOT)) {
    return false;
  }

  if (node.closest(EXCLUDED_ANCESTORS)) {
    return false;
  }

  const style = window.getComputedStyle(node);
  return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
}

export function ownTextOf(node) {
  return Array.from(node.childNodes || [])
    .filter((child) => child.nodeType === Node.TEXT_NODE)
    .map((child) => child.textContent || "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isVisibleFormField(node) {
  if (!(node instanceof HTMLElement)) {
    return false;
  }

  if (node.getAttribute("aria-hidden") === "true") {
    return false;
  }

  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") {
    return false;
  }

  if (node.hasAttribute("disabled")) {
    return false;
  }

  return true;
}
