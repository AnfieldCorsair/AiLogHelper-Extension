/*
 * gemini content script: the export panel.
 *
 * If the chat looks incomplete (collapsed thoughts or older messages that are
 * not loaded), the user decides whether the extension may open and scroll.
 */
(function (root) {
  "use strict";

  const ns = root.AiLogHelper;
  const doc = root.document;
  const adapter = ns?.registry.get("gemini");
  if (!doc || !adapter || !adapter.matchesUrl(root.location.href)) {
    return;
  }

  let busy = false;
  let stopRequested = false;

  const panel = ns.createPanel(doc, { title: "AiLogHelper · Gemini", onOpen: reset });
  const exportButton = panel.addButton("Экспорт чата → ailog.json", start, { primary: true });
  // Loading history is cheap when there is nothing older, so "full" always does
  // both and does not depend on the guess about missing messages.
  const fullButton = panel.addButton("Догрузить историю, раскрыть мысли и экспортировать", () =>
    run({ expandThoughts: true, loadHistory: true })
  );
  const asIsButton = panel.addButton("Сохранить только то, что сейчас на странице", () =>
    run({ expandThoughts: false, loadHistory: false })
  );
  const stopButton = panel.addButton("Остановить и сохранить собранное", () => {
    stopRequested = true;
  });
  const diagnosticsButton = panel.addButton("Диагностика (без текста чата)", () => {
    ns.downloadJson(root, adapter.getDiagnostics(doc), "ailog-diagnostics-gemini.json");
  });

  function show({ main = false, full = false, asIs = false, stop = false }) {
    exportButton.hidden = !main;
    fullButton.hidden = !full;
    fullButton.classList.toggle("primary", !main);
    asIsButton.hidden = !asIs;
    stopButton.hidden = !stop;
    diagnosticsButton.disabled = stop;
  }

  function reset() {
    if (busy) {
      return;
    }
    show({ main: true, full: true });
    panel.setStatus("Экспорт открытого чата. Всё обрабатывается в браузере.");
    panel.setNotes([]);
  }

  function start() {
    const state = adapter.inspect(doc);
    if (!state.turns) {
      panel.setStatus("Сообщения не найдены. Откройте чат Gemini.", "error");
      return;
    }
    if (!state.collapsedThoughts && !state.historyMayBeIncomplete) {
      run({ expandThoughts: false, loadHistory: false });
      return;
    }

    const problems = [];
    if (state.historyMayBeIncomplete) {
      problems.push("Старые сообщения могли не загрузиться.");
    }
    if (state.collapsedThoughts) {
      problems.push(`Свёрнутых рассуждений: ${state.collapsedThoughts}.`);
    }
    show({ full: true, asIs: true });
    panel.setStatus("Чат может быть неполным. Расширение может само прокрутить и раскрыть страницу.");
    panel.setNotes(problems);
  }

  async function run(options) {
    if (busy) {
      return;
    }
    busy = true;
    stopRequested = false;
    const startPath = root.location.pathname;
    const moved = () => root.location.pathname !== startPath;
    let session = null;
    show({ stop: true });
    panel.setStatus("Читаю чат…");
    panel.setNotes([]);

    try {
      session = await adapter.prepare(doc, {
        ...options,
        shouldStop: () => stopRequested || moved(),
        onProgress: ({ turns }) => panel.setStatus(`Читаю чат… сообщений: ${turns}`)
      });
      if (moved()) {
        throw new ns.ailog.AdapterError("MOVED", "Открыт другой чат: экспорт отменён.");
      }
      const result = adapter.extract(doc, { turns: session.turns, report: session.report });
      ns.downloadJson(root, result, ns.ailog.filenameFor(result.conversation.title || "gemini-chat"));
      panel.setStatus(`Готово: сообщений ${result.integrity.turn_count}. Файл сохранён в загрузки.`, "ok");
      panel.setNotes(result.diagnostics.warnings.slice(0, 5));
    } catch (error) {
      panel.setStatus(error?.code ? error.message : "Не удалось экспортировать чат.", "error");
    } finally {
      if (!moved()) {
        session?.restore();
      }
      busy = false;
      show({ main: true, full: true });
    }
  }
})(globalThis);
