/*
 * gemini PlatformAdapter (captureModes ["dom"]).
 *
 * Gemini loads older messages only while scrolling up and keeps "thinking"
 * collapsed. prepare() can open the thoughts and walk the history, collecting
 * turns on the way (in case the page also unmounts off-screen turns), then
 * puts the page back. Nothing is requested from the network.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});
  const S = ns.selectors.gemini;
  const L = ns.selectors.geminiLists;
  const dom = ns.dom;

  // Gemini is reported to load about this many exchanges at a time.
  const HISTORY_PAGE = 10;
  const LANGUAGE_ALIASES = { "c++": "cpp", "c#": "csharp", shell: "bash", "plain text": "", plaintext: "", text: "" };
  // quietMs applies near the top, where older messages are fetched; stepQuietMs
  // to the steps through messages that are already there.
  const TIMING = { quietMs: 600, stepQuietMs: 150, maxSettleMs: 3000, expandTimeoutMs: 4000, maxRounds: 2000, idleRounds: 5 };
  // Private-use characters mark attachment positions until turns are numbered.
  const MARK = /\uE000(\d+)\uE001/g;

  function matchesUrl(url) {
    return ns.registry.hostMatches("gemini", url);
  }

  // /app/<id>, /u/1/app/<id>, /gem/<gem>/<id>, /share/<id>
  function chatIdFromUrl(url) {
    if (!matchesUrl(url)) {
      return null;
    }
    const match = new URL(url).pathname.match(/^(?:\/u\/\d+)?\/(?:app|share|gem\/[^/]+)\/([A-Za-z0-9_-]{6,})\/?$/);
    return match ? match[1] : null;
  }

  function findTurns(doc) {
    const users = dom.queryCascade(doc, S["turn.user"]);
    const models = dom.queryCascade(doc, S["turn.model"]);
    const list = [
      ...users.elements.map((element) => ({ role: "user", element })),
      ...models.elements.map((element) => ({ role: "model", element }))
    ].sort((a, b) => dom.documentOrder(a.element, b.element));
    return { list, levels: { user: users.level, model: models.level } };
  }

  // An inert copy: scripts do not run and images are not requested again.
  function inertClone(element) {
    return element.ownerDocument.implementation.createHTMLDocument("").importNode(element, true);
  }

  // Visible label of a control or chip: text pieces joined, icons skipped.
  function labelText(element) {
    const parts = [];
    const walk = (node) => {
      if (node.nodeType === 3) {
        parts.push(node.data);
      } else if (node.nodeType === 1 && !node.matches(L.icons)) {
        node.childNodes.forEach(walk);
      }
    };
    if (element) {
      walk(element);
    }
    return dom.cleanText(parts.join(" "));
  }

  function hasText(element) {
    return Boolean(element.textContent.trim());
  }

  function replaceMath(scope, info) {
    const doc = scope.ownerDocument;
    const swap = (element, tex) => {
      const display = Boolean(element.closest(L.mathDisplay));
      element.replaceWith(ns.markdown.verbatim(doc, display ? `$$\n${tex}\n$$` : `$${tex}$`, display));
    };

    dom.topLevel(Array.from(scope.querySelectorAll(L.mathSource))).forEach((element) => {
      const tex = (element.getAttribute("data-math") || element.getAttribute("data-math-source") || "").trim();
      if (tex) {
        swap(element, tex);
      }
    });
    dom.topLevel(Array.from(scope.querySelectorAll(L.mathRendered))).forEach((element) => {
      if (element.querySelector("ailh-verbatim")) {
        return;
      }
      const tex = element.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim();
      if (tex) {
        swap(element, tex);
      } else {
        info.mathWithoutTex += 1;
      }
    });
  }

  function normalizeLanguage(value) {
    const name = dom.cleanText(value).toLowerCase().replace(/\s+code(\s+block)?$/, "");
    if (Object.prototype.hasOwnProperty.call(LANGUAGE_ALIASES, name)) {
      return LANGUAGE_ALIASES[name];
    }
    return /^[a-z0-9+#._-]{1,20}$/.test(name) ? name : "";
  }

  function replaceCodeBlocks(scope) {
    dom.topLevel(Array.from(scope.querySelectorAll(L.codeBlock))).forEach((block) => {
      const code = dom.firstMatch(block, S["code.content"]);
      const header = dom.firstMatch(block, S["code.language"]);
      const pre = scope.ownerDocument.createElement("pre");
      pre.setAttribute("data-language", normalizeLanguage(header?.getAttribute("aria-label") || labelText(header)));
      pre.textContent = (code || block).textContent;
      block.replaceWith(pre);
    });
  }

  function isDecorativeImage(image) {
    const size = Math.max(Number(image.getAttribute("width")) || 0, Number(image.getAttribute("height")) || 0);
    return (
      (size > 0 && size <= 48) ||
      Boolean(image.closest(L.decorativeImage)) ||
      /avatar|icon|logo|favicon/i.test(image.getAttribute("class") || "") ||
      /favicon|drive-thirdparty|\/icons?\//i.test(image.getAttribute("src") || "")
    );
  }

  // Adds an attachment and returns the marker that stands for it in the text.
  function addAttachment(info, attachment) {
    info.attachments.push(attachment);
    return `\uE000${info.attachments.length - 1}\uE001`;
  }

  function mediaFields(element, attribute) {
    const url =
      element.closest("[data-full-size-image-uri]")?.getAttribute("data-full-size-image-uri") ||
      element.getAttribute(attribute) ||
      "";
    const name = dom.cleanText(element.getAttribute("alt") || element.getAttribute("title"));
    return { ...(name ? { name } : {}), ...(/^https:\/\//i.test(url) ? { url } : {}) };
  }

  function replaceMedia(scope, info) {
    const doc = scope.ownerDocument;
    const swap = (element, attachment) => {
      element.replaceWith(ns.markdown.verbatim(doc, addAttachment(info, attachment), true));
    };

    scope.querySelectorAll(L.canvas).forEach((chip) => {
      info.canvas += 1;
      const name = labelText(chip).slice(0, 120);
      swap(chip, { kind: "canvas", label: "Canvas", ...(name ? { name } : {}) });
    });
    scope.querySelectorAll("video").forEach((video) => {
      swap(video, { kind: "video", label: "Видео", ...mediaFields(video, "src") });
    });
    scope.querySelectorAll("img").forEach((image) => {
      if (isDecorativeImage(image)) {
        image.remove();
      } else {
        swap(image, { kind: "image", label: "Изображение", ...mediaFields(image, "src") });
      }
    });
  }

  // Buttons go, but attachment markers inside them (lightbox images) stay.
  function dropButtons(scope) {
    scope.querySelectorAll("button").forEach((button) => {
      button.replaceWith(...button.querySelectorAll("ailh-verbatim"));
    });
    dom.removeAll(scope, L.icons);
  }

  // Cleans a clone of answer-like content and returns it as Markdown.
  function renderRich(clone, cascade, info) {
    dom.removeAll(clone, `${L.hidden}, ${L.answerChrome}`);
    replaceMath(clone, info);
    replaceCodeBlocks(clone);
    dom.removeAll(clone, '[aria-hidden="true"]');
    replaceMedia(clone, info);
    dropButtons(clone);

    const matched = cascade ? dom.queryCascade(clone, cascade).elements : [];
    return (matched.length ? matched : [clone]).map((element) => ns.markdown.toMarkdown(element)).filter(Boolean).join("\n\n");
  }

  function thoughtBlocks(element) {
    return dom.queryCascade(element, S["model.thoughts"]).elements;
  }

  function thoughtBody(block) {
    if (block.matches(S["thoughts.body"].primary)) {
      return hasText(block) ? block : null;
    }
    return dom.firstMatch(block, S["thoughts.body"], hasText);
  }

  function pendingToggles(element) {
    return thoughtBlocks(element)
      .filter((block) => !thoughtBody(block))
      .map((block) => dom.firstMatch(block, S["thoughts.toggle"]))
      .filter(Boolean);
  }

  function emptyInfo() {
    return { attachments: [], mathWithoutTex: 0, canvas: 0 };
  }

  function parseUserTurn(element) {
    const info = emptyInfo();
    const clone = inertClone(element);
    dom.removeAll(clone, L.hidden);
    const markers = [];

    dom.queryCascade(clone, S["user.files"]).elements.forEach((file) => {
      // An image upload is recorded below; a type icon does not count.
      if (Array.from(file.querySelectorAll("img")).some((image) => !isDecorativeImage(image))) {
        return;
      }
      const name =
        labelText(dom.firstMatch(file, S["file.name"])) || dom.cleanText(file.getAttribute("aria-label")) || labelText(file);
      markers.push(addAttachment(info, { kind: "file", label: "Файл", ...(name ? { name } : {}) }));
    });
    clone.querySelectorAll("img").forEach((image) => {
      if (!isDecorativeImage(image)) {
        markers.push(addAttachment(info, { kind: "image", label: "Изображение", ...mediaFields(image, "src") }));
      }
      image.remove();
    });

    dom.removeAll(clone, L.userFiles);
    replaceMath(clone, info);
    dom.removeAll(clone, `button, ${L.icons}`);

    const matched = dom.queryCascade(clone, S["user.text"]).elements;
    const text = (matched.length ? matched : [clone]).map(dom.verbatimText).filter(Boolean).join("\n");
    return {
      role: "user",
      text: [markers.join("\n"), text].filter(Boolean).join("\n"),
      thoughts: [],
      collapsed: 0,
      ...info
    };
  }

  function parseModelTurn(element) {
    const info = emptyInfo();
    const thoughts = [];
    let collapsed = 0;

    thoughtBlocks(element).forEach((block) => {
      const body = thoughtBody(block);
      const own = emptyInfo();
      const text = body ? renderRich(inertClone(body), null, own).replace(MARK, "").trim() : "";
      info.mathWithoutTex += own.mathWithoutTex;
      if (text) {
        thoughts.push(text);
      } else if (dom.firstMatch(block, S["thoughts.toggle"])) {
        collapsed += 1;
      }
    });

    const clone = inertClone(element);
    dom.removeAll(clone, L.thoughtsAll);
    let text = renderRich(clone, S["model.body"], info);
    // Media outside the answer body still needs a visible position.
    const missing = info.attachments.map((_, i) => `\uE000${i}\uE001`).filter((mark) => !text.includes(mark));
    text = [text, ...missing].filter(Boolean).join("\n\n");

    return { role: "model", text, thoughts, collapsed, ...info };
  }

  function containerId(element) {
    return element.closest(".conversation-container")?.id || element.getAttribute("data-message-id") || "";
  }

  // All turns that are in the DOM right now. `cache` skips unchanged elements
  // while the history is walked, where every step looks at the whole chat.
  function parseMounted(doc, cache) {
    return findTurns(doc)
      .list.map(({ role, element }) => {
        const signature = `${element.textContent.length}:${element.getElementsByTagName("*").length}`;
        const cached = cache?.get(element);
        if (cached?.signature === signature) {
          return cached.turn;
        }
        const turn = role === "user" ? parseUserTurn(element) : parseModelTurn(element);
        const id = containerId(element);
        // With an ID only the start of the text is needed, so that an answer
        // that is still being written stays one turn.
        turn.key = `${id}|${role}|${id ? turn.text.slice(0, 40) : turn.text}`;
        cache?.set(element, { signature, turn });
        return turn;
      })
      .filter((turn) => turn.text || turn.thoughts.length || turn.attachments.length || turn.collapsed);
  }

  // Of two captures of one turn, the one that has more of it.
  function richer(known, fresh) {
    if (known.thoughts.length !== fresh.thoughts.length) {
      return fresh.thoughts.length > known.thoughts.length ? fresh : known;
    }
    return fresh.text.length >= known.text.length ? fresh : known;
  }

  // Ordered union of two snapshots (longest common subsequence of turn keys).
  // Unrelated turns of `snapshot` go first: history is walked upwards.
  function mergeTurns(known, snapshot) {
    const table = Array.from({ length: known.length + 1 }, () => new Array(snapshot.length + 1).fill(0));
    for (let i = known.length - 1; i >= 0; i -= 1) {
      for (let j = snapshot.length - 1; j >= 0; j -= 1) {
        table[i][j] =
          known[i].key === snapshot[j].key ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }

    const merged = [];
    let i = 0;
    let j = 0;
    while (i < known.length && j < snapshot.length) {
      if (known[i].key === snapshot[j].key) {
        merged.push(richer(known[i], snapshot[j]));
        i += 1;
        j += 1;
      } else if (table[i][j + 1] >= table[i + 1][j]) {
        merged.push(snapshot[j]);
        j += 1;
      } else {
        merged.push(known[i]);
        i += 1;
      }
    }
    return merged.concat(known.slice(i), snapshot.slice(j));
  }

  function inspect(doc) {
    const { list } = findTurns(doc);
    const userTurns = list.filter((turn) => turn.role === "user").length;
    return {
      turns: list.length,
      collapsedThoughts: list
        .filter((turn) => turn.role === "model")
        .reduce((sum, turn) => sum + pendingToggles(turn.element).length, 0),
      historyMayBeIncomplete: userTurns >= HISTORY_PAGE
    };
  }

  function findScroller(doc) {
    const candidates = dom.LEVELS.flatMap((level) =>
      dom.queryCascade(doc, { primary: S["chat.scroller"][level] }).elements
    );
    return (
      candidates.find((element) => element.scrollHeight > element.clientHeight + 1) ||
      candidates[0] ||
      doc.scrollingElement
    );
  }

  // Waits until the chat stops changing.
  function settle(win, target, { quietMs, maxSettleMs }) {
    return new Promise((resolve) => {
      let quiet;
      let observer;
      const done = () => {
        observer.disconnect();
        win.clearTimeout(quiet);
        win.clearTimeout(limit);
        resolve();
      };
      const limit = win.setTimeout(done, maxSettleMs);
      observer = new win.MutationObserver(() => {
        win.clearTimeout(quiet);
        quiet = win.setTimeout(done, quietMs);
      });
      observer.observe(target, { childList: true, subtree: true, characterData: true });
      quiet = win.setTimeout(done, quietMs);
    });
  }

  async function prepare(doc, options = {}) {
    const { expandThoughts = true, loadHistory = false, onProgress, shouldStop = () => false } = options;
    const timing = { ...TIMING, ...options.timing };
    const win = doc.defaultView;
    const tried = new Set();
    const opened = [];
    const report = { thoughts_expanded: 0, thoughts_failed: 0, history_loaded: false, history_complete: null, rounds: 0 };
    const cache = new WeakMap();
    let turns = [];
    let scroller = null;
    let fromBottom = 0;
    let failuresInARow = 0;

    const restore = () => {
      opened
        .splice(0)
        .reverse()
        .filter((toggle) => toggle.isConnected)
        .forEach((toggle) => toggle.click());
      if (scroller && report.history_loaded) {
        scroller.scrollTop = Math.max(0, scroller.scrollHeight - fromBottom);
      }
    };

    const expand = async () => {
      for (const { role, element } of findTurns(doc).list) {
        if (role !== "model") {
          continue;
        }
        for (const toggle of pendingToggles(element)) {
          if (shouldStop() || failuresInARow >= 3) {
            return;
          }
          if (tried.has(toggle)) {
            continue;
          }
          tried.add(toggle);
          const block = toggle.closest(L.thoughtsAll) || element;
          toggle.click();
          opened.push(toggle);
          const ok = await dom.waitFor(win, () => Boolean(thoughtBody(block)), timing.expandTimeoutMs);
          report[ok ? "thoughts_expanded" : "thoughts_failed"] += 1;
          failuresInARow = ok ? 0 : failuresInARow + 1;
        }
      }
    };

    const capture = async () => {
      if (expandThoughts) {
        await expand();
      }
      turns = mergeTurns(turns, parseMounted(doc, cache));
      onProgress?.({ turns: turns.length });
    };

    try {
      scroller = findScroller(doc);
      fromBottom = scroller ? scroller.scrollHeight - scroller.scrollTop : 0;
      await capture();

      if (loadHistory && scroller) {
        report.history_loaded = true;
        report.history_complete = false;
        let idle = 0;
        while (report.rounds < timing.maxRounds && !shouldStop()) {
          report.rounds += 1;
          const before = turns.length;
          const previousTop = scroller.scrollTop;
          scroller.scrollTop = Math.max(0, previousTop - Math.max(scroller.clientHeight * 0.8, 600));
          if (scroller.scrollTop <= 0) {
            // Some lists load per message, others at the very top: try both.
            findTurns(doc).list[0]?.element.scrollIntoView?.({ block: "start" });
            scroller.scrollTop = 0;
          }
          scroller.dispatchEvent(new win.Event("scroll"));
          const nearTop = scroller.scrollTop <= scroller.clientHeight;
          await settle(win, scroller, nearTop ? timing : { ...timing, quietMs: timing.stepQuietMs });
          await capture();
          // Progress is a new message or real upward movement. scrollTop need
          // not reach 0: scrollIntoView() keeps the container padding.
          const movedUp = scroller.scrollTop < previousTop - 1;
          idle = turns.length === before && !movedUp ? idle + 1 : 0;
          if (idle >= timing.idleRounds) {
            report.history_complete = true;
            break;
          }
        }
      }
    } catch (error) {
      restore();
      throw error;
    }

    return { turns, report, restore };
  }

  function readTitle(doc) {
    const clean = (value) => dom.cleanText(String(value || "").replace(/[\u200e\u200f]/g, ""));
    for (const level of dom.LEVELS) {
      const found = dom.queryCascade(doc, { primary: S["chat.title"][level] }, hasText).elements;
      if (found.length === 1) {
        return clean(labelText(found[0]));
      }
    }
    const tab = clean(doc.title).replace(/\s*[-–—|]\s*(Google )?Gemini$/i, "");
    return /^(Google )?Gemini$/i.test(tab) ? "" : tab;
  }

  // Replaces attachment markers with "[Label N]", numbered through the chat.
  function numberAttachments(turns) {
    let count = 0;
    return turns.map((turn) => {
      const attachments = turn.attachments.map((item) => {
        count += 1;
        return { ...item, label: `${item.label} ${count}` };
      });
      return {
        role: turn.role,
        text: turn.text.replace(MARK, (_, i) => `[${attachments[Number(i)].label}]`),
        thoughts: turn.thoughts,
        attachments
      };
    });
  }

  function detect(doc, url = doc?.location?.href) {
    if (!matchesUrl(url)) {
      return { matched: false, confidence: "low", reason: "not-a-gemini-page" };
    }
    const { list, levels } = findTurns(doc);
    if (!list.length) {
      return { matched: false, confidence: "low", reason: "no-chat-turns" };
    }
    const used = [levels.user, levels.model];
    let confidence = used.every((level) => level === "primary") ? "high" : "medium";
    if (used.includes("lastResort")) {
      confidence = "low";
    }
    return { matched: true, confidence, reason: `user:${levels.user}+model:${levels.model}` };
  }

  function extract(doc, { url = doc.location?.href, turns, report, now } = {}) {
    const parsed = turns || parseMounted(doc);
    if (!parsed.length) {
      throw new ns.ailog.AdapterError("EMPTY", "На странице не найдено сообщений чата. Откройте чат Gemini.");
    }

    const detection = detect(doc, url);
    const total = (key) => parsed.reduce((sum, turn) => sum + turn[key], 0);
    const collapsed = total("collapsed");
    const mathWithoutTex = total("mathWithoutTex");
    const canvas = total("canvas");
    const userTurns = parsed.filter((turn) => turn.role === "user").length;
    const warnings = [];

    if (collapsed) {
      warnings.push(`Свёрнутые рассуждения не прочитаны: ${collapsed}.`);
    }
    if (report?.history_loaded && !report.history_complete) {
      warnings.push("Загрузка истории остановлена до начала чата: старые сообщения могут отсутствовать.");
    } else if (!report?.history_loaded && userTurns >= HISTORY_PAGE) {
      warnings.push("История не догружалась: Gemini подгружает старые сообщения только при прокрутке.");
    }
    if (mathWithoutTex) {
      warnings.push(`Формулы без TeX-исходника (текст может быть искажён): ${mathWithoutTex}.`);
    }
    if (canvas) {
      warnings.push(`Содержимое Canvas не переносится, только название: ${canvas}.`);
    }
    if (dom.firstMatch(doc, S["chat.drafts"])) {
      warnings.push("Есть варианты ответа (черновики): экспортирован только показанный.");
    }
    if (dom.firstMatch(doc, S["chat.generating"])) {
      warnings.push("Ответ ещё генерировался во время экспорта и может быть обрезан.");
    }
    if (detection.confidence === "low") {
      warnings.push("Разметка страницы отличается от ожидаемой: проверьте экспорт вручную.");
    }

    const modeLabel = labelText(dom.firstMatch(doc, S["chat.mode"], hasText));
    return ns.ailog.buildDocument({
      source: {
        platform: "gemini",
        url: String(url || "").split(/[?#]/)[0] || null,
        chat_id: chatIdFromUrl(url),
        extractor: ns.ailog.extractorId("gemini-dom")
      },
      conversation: {
        title: readTitle(doc),
        // Gemini does not label past answers with a model. The picker shows the
        // mode selected now, so it is kept as a setting, not as a model name.
        run_settings: modeLabel ? { ui_mode_label: modeLabel } : {}
      },
      turns: numberAttachments(parsed),
      diagnostics: {
        detection_reason: detection.reason,
        warnings,
        stats: {
          collapsed_thoughts: collapsed,
          math_without_tex: mathWithoutTex,
          ...(report || {})
        }
      },
      now
    });
  }

  // Selector levels and counters only: no text, no URL, no chat ID.
  function getDiagnostics(doc, url = doc?.location?.href) {
    const selectors = {};
    for (const [key, cascade] of Object.entries(S)) {
      // Code and file selectors are relative to their block.
      const result = dom.queryCascade(doc, key.startsWith("code.") ? { primary: cascade.primary, fallback: cascade.fallback } : cascade);
      selectors[key] = { level: result.level, selector: result.selector, count: result.elements.length };
    }
    return {
      adapter: "gemini",
      extractor: ns.ailog.extractorId("gemini-dom"),
      frontend: doc.querySelector("user-query, model-response") ? "angular" : doc.querySelector("[data-chat-scrollport]") ? "react" : "unknown",
      detect: detect(doc, url),
      inspect: inspect(doc),
      chat_id_in_url: Boolean(chatIdFromUrl(url)),
      selectors
    };
  }

  ns.registry.register(
    ns.defineAdapter({
      id: "gemini",
      platform: "gemini",
      captureModes: ["dom"],
      matchesUrl,
      detect,
      getDiagnostics,
      extract,
      prepare,
      inspect,
      parseMounted,
      mergeTurns,
      chatIdFromUrl
    })
  );
})(globalThis);
