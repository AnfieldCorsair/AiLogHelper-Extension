"use strict";

// Native Messaging bridge — INTERFACE STUB (not activated in this phase).
//
// Planned protocol for the Analyzer integration (slh-bridge):
//   - stdio transport with a 4-byte length prefix;
//   - packets: BEGIN / CHUNK / END / ACK, chunks <= 512 KB (Chrome 1 MB limit);
//   - every packet carries a sha256 checksum;
//   - authorization by extension_id; NO public TCP ports.
//
// The "nativeMessaging" permission is intentionally NOT declared in
// manifest.json yet — enabling it requires a host-native manifest and is
// out of scope for this task. Nothing here calls chrome.runtime.connectNative.

export const NATIVE_APP_NAME = "com.ailoghelper.bridge";

export const NATIVE_STATUS = {
  NOT_CONFIGURED: "not-configured"
};

/** Whether the native bridge can be used (always false until phase 2). */
export function isNativeAvailable() {
  return false;
}

/**
 * Send a payload to the local analyzer over the native bridge.
 * @returns {Promise<{ok: false, reason: string}>} always a structured
 *          refusal until the nativeMessaging permission is enabled.
 */
export async function sendToAnalyzer(_payload) {
  return { ok: false, reason: NATIVE_STATUS.NOT_CONFIGURED };
}
