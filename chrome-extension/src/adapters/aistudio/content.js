/*
 * aistudio content script: the converter panel.
 */
(function (root) {
  "use strict";

  const ns = root.AiLogHelper;
  const doc = root.document;
  const adapter = ns?.registry.get("aistudio");
  if (!doc || !adapter || !adapter.matchesUrl(root.location.href)) {
    return;
  }

  const panel = ns.createPanel(doc, { title: "AiLogHelper · AI Studio", onOpen: refresh });
  const driveLink = panel.addLink("1. Скачать файл этого чата с Google Диска");
  panel.addFileButton("2. Выбрать файл чата → ailog.json", convertFile);
  panel.addButton("Диагностика (без текста чата)", () => {
    ns.downloadJson(root, adapter.getDiagnostics(doc), "ailog-diagnostics-aistudio.json");
  });

  function refresh() {
    const url = adapter.driveDownloadUrl(root.location.href);
    driveLink.hidden = !url;
    if (url) {
      driveLink.href = url;
    }
    panel.setStatus(
      "Чат, рассуждения и настройки берутся из файла на Google Диске. Подойдёт и файл без «.json» в имени."
    );
    panel.setNotes([]);
  }

  function readText(file) {
    return new Promise((resolve, reject) => {
      const reader = new root.FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  }

  async function convertFile(file) {
    try {
      const result = adapter.convert(await readText(file), { fileName: file.name });
      ns.downloadJson(root, result, ns.ailog.filenameFor(result.conversation.title));
      panel.setStatus(`Готово: сообщений ${result.integrity.turn_count}. Файл сохранён в загрузки.`, "ok");
      panel.setNotes(result.diagnostics.warnings.slice(0, 5));
    } catch (error) {
      panel.setStatus(error?.code ? error.message : "Не удалось преобразовать файл.", "error");
      panel.setNotes([]);
    }
  }
})(globalThis);
