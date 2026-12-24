/*
 * AiLogHelper core: the PlatformAdapter contract.
 *
 * An adapter only knows how to turn its platform's page (or raw file) into an
 * `ailog.schema.v1` document. It never renders exports.
 *
 *   id            "gemini", "aistudio", ...
 *   platform      value written to source.platform
 *   captureModes  ["dom"] and/or ["file"]
 *   matchesUrl(url)          -> boolean
 *   detect(doc, url?)        -> { matched, confidence, reason }
 *   getDiagnostics(doc, url?) -> counters and selector levels, never chat text
 *   extract(doc, context)    -> ailog document        (captureModes "dom")
 *   convert(text, context)   -> ailog document        (captureModes "file")
 *   prepare(doc, options)    -> Promise<{ turns, report, restore() }>   (optional;
 *                               pass turns and report on to extract())
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  function defineAdapter(spec) {
    const required = ["id", "platform", "captureModes", "matchesUrl", "detect", "getDiagnostics"];
    if (spec.captureModes?.includes("dom")) {
      required.push("extract");
    }
    if (spec.captureModes?.includes("file")) {
      required.push("convert");
    }

    const missing = required.filter((key) => spec[key] === undefined || spec[key] === null);
    if (missing.length || !spec.captureModes?.length) {
      throw new TypeError(`PlatformAdapter "${spec.id}" is missing: ${missing.join(", ") || "captureModes"}`);
    }

    return Object.freeze({ ...spec });
  }

  ns.defineAdapter = defineAdapter;
})(globalThis);
