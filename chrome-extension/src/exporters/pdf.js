"use strict";

// PDF exporter. The ONLY exporter allowed to touch rendering primitives: the
// locally bundled html2pdf renderer needs a live DOM to lay out the document.
// Input is still ailog.schema.v1 — it never reads the page.

import { renderMarkdown } from "./markdown.js";

/** Render the document to a PDF Blob via the local html2pdf bundle. */
export async function renderPdf(doc, options = {}) {
  if (typeof globalThis.html2pdf !== "function") {
    throw new Error("html2pdf renderer is not available");
  }

  const markdown = renderMarkdown(doc, options);
  const pdfBlob = await html2pdf()
    .from(markdown)
    .set({
      title: options.title || "chat-export",
      filename: options.filename || "chat-export.pdf"
    })
    .outputPdf();

  return pdfBlob;
}

function blobToDataUri(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("PDF data URI conversion failed"));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(blob);
  });
}

/** Render to { mimeType, url } data URI, ready for chrome.downloads. */
export async function renderPdfDataUri(doc, options = {}) {
  const blob = await renderPdf(doc, options);
  return {
    mimeType: "application/pdf",
    url: await blobToDataUri(blob)
  };
}
