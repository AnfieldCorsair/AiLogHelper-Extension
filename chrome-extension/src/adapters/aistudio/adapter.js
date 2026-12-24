/*
 * aistudio PlatformAdapter.
 *
 * AI Studio virtualises the chat, so nothing is read from the page: the user
 * downloads the chat file from Google Drive and the extension converts it
 * locally (captureModes ["file"]). The DOM is used only for detection and
 * diagnostics.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});
  const SELECTORS = ns.selectors.aistudio;

  function matchesUrl(url) {
    return ns.registry.hostMatches("aistudio", url);
  }

  // /prompts/<id>, /u/1/prompts/<id> or the older /app/prompts/<id>.
  // The ID is the Drive file ID of the chat ("new_chat" is shorter).
  function promptIdFromUrl(url) {
    if (!matchesUrl(url)) {
      return null;
    }
    const match = new URL(url).pathname.match(/^(?:\/u\/\d+)?(?:\/app)?\/prompts\/([A-Za-z0-9_-]{16,})\/?$/);
    return match ? match[1] : null;
  }

  // A plain link for the user to click; the extension itself fetches nothing.
  function driveDownloadUrl(url) {
    const id = promptIdFromUrl(url);
    if (!id) {
      return null;
    }
    const parsed = new URL(url);
    const account = parsed.pathname.match(/^\/u\/(\d+)\//)?.[1] || parsed.searchParams.get("authuser");
    const suffix = account ? `&authuser=${encodeURIComponent(account)}` : "";
    return `https://drive.google.com/uc?export=download&id=${id}${suffix}`;
  }

  function detect(doc, url = doc?.location?.href) {
    if (!matchesUrl(url)) {
      return { matched: false, confidence: "low", reason: "not-an-aistudio-page" };
    }
    const turns = ns.dom.queryCascade(doc, SELECTORS["chat.turn"]);
    if (!turns.elements.length) {
      return { matched: false, confidence: "low", reason: "no-chat-turns" };
    }
    const hasId = Boolean(promptIdFromUrl(url));
    return {
      matched: true,
      confidence: hasId && turns.level === "primary" ? "high" : "medium",
      reason: `turns:${turns.level}${hasId ? "+prompt-id" : ""}`
    };
  }

  // Selector levels and counters only: no text, no URL, no chat ID.
  function getDiagnostics(doc, url = doc?.location?.href) {
    const selectors = {};
    for (const [key, cascade] of Object.entries(SELECTORS)) {
      const result = ns.dom.queryCascade(doc, cascade);
      selectors[key] = { level: result.level, selector: result.selector, count: result.elements.length };
    }
    return {
      adapter: "aistudio",
      extractor: ns.ailog.extractorId("aistudio-raw-json"),
      detect: detect(doc, url),
      prompt_id_in_url: Boolean(promptIdFromUrl(url)),
      selectors
    };
  }

  ns.registry.register(
    ns.defineAdapter({
      id: "aistudio",
      platform: "aistudio",
      captureModes: ["file"],
      matchesUrl,
      detect,
      getDiagnostics,
      detectRaw: ns.aistudioRaw.detectRaw,
      convert: ns.aistudioRaw.convert,
      promptIdFromUrl,
      driveDownloadUrl
    })
  );
})(globalThis);
