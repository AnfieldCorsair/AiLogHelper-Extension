"use strict";

// The single extension point of AiLogHelper. New platforms (Google AI Studio,
// Gemini, DeepSeek, ChatGPT, ...) register here and become available to the
// whole pipeline without touching core code.

const adapters = [];

/** Register a PlatformAdapter. Later registrations with the same id win. */
export function registerAdapter(adapter) {
  if (!adapter || typeof adapter.id !== "string" || !adapter.id) {
    throw new Error("registerAdapter: adapter.id must be a non-empty string");
  }

  const existing = adapters.findIndex((item) => item.id === adapter.id);
  if (existing >= 0) {
    adapters.splice(existing, 1);
  }

  adapters.push(adapter);
  return adapter;
}

/** @returns {Array} all registered adapters in registration order */
export function listAdapters() {
  return adapters.slice();
}

/** First adapter whose matches(url) accepts the URL, or null. */
export function findAdapter(url) {
  if (!(url instanceof URL)) {
    return null;
  }

  return adapters.find((adapter) => {
    try {
      return Boolean(adapter.matches(url));
    } catch (error) {
      return false;
    }
  }) || null;
}

/** Test helper: drop all registrations. */
export function clearAdapters() {
  adapters.length = 0;
}
