"use strict";

// AiLogHelper MV3 service worker: downloads + native bridge status.

import { downloadFile, INBOX_DIR } from "./download-service.js";
import { isNativeAvailable, NATIVE_APP_NAME } from "./native-client.js";

const PING_TYPES = ["AILOG_PING", "ARENA_EXPORTER_PING"];
const DOWNLOAD_TYPES = ["AILOG_DOWNLOAD", "ARENA_EXPORTER_DOWNLOAD"];

chrome.runtime.onInstalled.addListener(() => {
  console.info("[AiLogHelper Extension] Service worker ready.");
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  if (PING_TYPES.includes(message.type)) {
    sendResponse({ ok: true, phase: "ready", inboxDir: INBOX_DIR });
    return false;
  }

  if (message.type === "AILOG_NATIVE_STATUS") {
    sendResponse({
      ok: true,
      available: isNativeAvailable(),
      app: NATIVE_APP_NAME
    });
    return false;
  }

  if (DOWNLOAD_TYPES.includes(message.type)) {
    downloadFile(message)
      .then((downloadId) => {
        sendResponse({ ok: true, downloadId });
      })
      .catch((error) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        });
      });

    return true;
  }

  return false;
});
