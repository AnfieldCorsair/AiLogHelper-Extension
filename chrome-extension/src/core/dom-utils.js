/*
 * AiLogHelper core: DOM helpers shared by adapters.
 *
 * A selector cascade is { primary, fallback, lastResort }. The first level that
 * matches anything wins, so a redesigned page degrades to a looser selector
 * instead of silently mixing strict and loose matches.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  const LEVELS = ["primary", "fallback", "lastResort"];
  const OWN_UI = "[data-ailoghelper]";

  function topLevel(elements) {
    const set = new Set(elements);
    return elements.filter((element) => {
      let parent = element.parentElement;
      while (parent) {
        if (set.has(parent)) {
          return false;
        }
        parent = parent.parentElement;
      }
      return true;
    });
  }

  function safeQueryAll(scope, selector) {
    try {
      return Array.from(scope.querySelectorAll(selector));
    } catch {
      return [];
    }
  }

  // Returns { elements, level, selector }. `accept` filters matches before a
  // level counts as successful.
  function queryCascade(scope, cascade, accept) {
    for (const level of LEVELS) {
      const selector = cascade?.[level];
      if (!selector || !scope) {
        continue;
      }
      let found = safeQueryAll(scope, selector).filter((element) => !element.closest(OWN_UI));
      if (accept) {
        found = found.filter(accept);
      }
      if (found.length) {
        return { elements: topLevel(found), level, selector };
      }
    }
    return { elements: [], level: null, selector: null };
  }

  function firstMatch(scope, cascade, accept) {
    return queryCascade(scope, cascade, accept).elements[0] || null;
  }

  function documentOrder(a, b) {
    if (a === b) {
      return 0;
    }
    return a.compareDocumentPosition(b) & 4 ? -1 : 1;
  }

  function removeAll(scope, selector) {
    safeQueryAll(scope, selector).forEach((element) => element.remove());
  }

  function cleanText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  const LINE_BLOCKS = new Set(["p", "div", "li", "pre", "section", "article", "ul", "ol", "blockquote", "tr"]);

  // Text exactly as typed: keeps indentation and line breaks, unlike textContent
  // (which loses <br>) and unlike Markdown conversion (which collapses spaces).
  function verbatimText(element) {
    let out = "";
    const newline = () => {
      if (out && !out.endsWith("\n")) {
        out += "\n";
      }
    };

    const walk = (node) => {
      if (node.nodeType === 3) {
        // Indentation of the page source next to a block is not user text.
        const formatting =
          !node.data.trim() &&
          node.data.includes("\n") &&
          [node.previousElementSibling, node.nextElementSibling].some((el) => el && LINE_BLOCKS.has(el.localName));
        if (!formatting) {
          out += node.data;
        }
        return;
      }
      if (node.nodeType !== 1) {
        return;
      }
      if (node.localName === "br") {
        out += "\n";
        return;
      }
      const block = LINE_BLOCKS.has(node.localName);
      if (block) {
        newline();
      }
      node.childNodes.forEach(walk);
      if (block) {
        newline();
      }
    };

    walk(element);
    return out.replace(/\r\n?/g, "\n").replace(/^\n+|\n+$/g, "");
  }

  // Polls until check() is true or the timeout passes.
  function waitFor(win, check, timeoutMs, pollMs = 50) {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        if (check()) {
          resolve(true);
        } else if (Date.now() - started >= timeoutMs) {
          resolve(false);
        } else {
          win.setTimeout(tick, pollMs);
        }
      };
      tick();
    });
  }

  ns.dom = { LEVELS, OWN_UI, queryCascade, firstMatch, topLevel, documentOrder, removeAll, cleanText, verbatimText, waitFor };
})(globalThis);
