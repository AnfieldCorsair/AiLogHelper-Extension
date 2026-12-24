/*
 * AiLogHelper core: save a JSON value as a local file (no network, no upload).
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  function downloadJson(win, value, filename) {
    const blob = new win.Blob([`${JSON.stringify(value, null, 2)}\n`], { type: "application/json" });
    const url = win.URL.createObjectURL(blob);
    const link = win.document.createElement("a");
    link.href = url;
    link.download = filename;
    link.setAttribute("data-ailoghelper", "download");
    link.style.display = "none";
    win.document.body.appendChild(link);
    link.click();
    link.remove();
    win.setTimeout(() => win.URL.revokeObjectURL(url), 30000);
  }

  ns.downloadJson = downloadJson;
})(globalThis);
