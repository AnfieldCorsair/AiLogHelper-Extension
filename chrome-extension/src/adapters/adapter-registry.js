/*
 * AiLogHelper adapter registry.
 *
 * PLATFORMS is the single declaration of supported sites. manifest.json must
 * list the same match patterns (checked by tests/registry.test.js). The Arena
 * exporter (content.js) predates the adapter contract and is not listed here.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  const PLATFORMS = Object.freeze([
    Object.freeze({ id: "aistudio", host: "aistudio.google.com", match: "https://aistudio.google.com/*" }),
    Object.freeze({ id: "gemini", host: "gemini.google.com", match: "https://gemini.google.com/*" })
  ]);

  const adapters = new Map();

  function hostMatches(id, url) {
    const entry = PLATFORMS.find((platform) => platform.id === id);
    if (!entry || !url) {
      return false;
    }
    try {
      const parsed = new URL(url);
      return parsed.protocol === "https:" && parsed.hostname === entry.host;
    } catch {
      return false;
    }
  }

  function register(adapter) {
    if (!PLATFORMS.some((platform) => platform.id === adapter.id)) {
      throw new Error(`Adapter "${adapter.id}" is not declared in adapter-registry.js`);
    }
    adapters.set(adapter.id, adapter);
    return adapter;
  }

  function get(id) {
    return adapters.get(id) || null;
  }

  function findByUrl(url) {
    return Array.from(adapters.values()).find((adapter) => adapter.matchesUrl(url)) || null;
  }

  ns.registry = { PLATFORMS, register, get, findByUrl, hostMatches, list: () => Array.from(adapters.values()) };
})(globalThis);
