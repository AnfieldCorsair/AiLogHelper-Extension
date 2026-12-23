"use strict";

// Interface every platform adapter implements. Adapters are the only layer
// that may read the DOM; they translate page structure into ailog.schema.v1.
// Exporters never see the DOM, adapters never see the export formats.

/**
 * @typedef {object} DetectResult
 * @property {boolean} matched          page recognized as a supported chat
 * @property {'none'|'low'|'high'} confidence
 * @property {'direct'|'side_by_side'|'multi_variant'} mode
 * @property {string} reason            machine-readable detection reason
 */

export class PlatformAdapter {
  constructor() {
    /** @type {string} stable adapter id, e.g. "arena" */
    this.id = "";
    /** @type {string} adapter version */
    this.version = "";
  }

  /** @param {URL} url @returns {boolean} */
  matches(_url) {
    throw new Error("PlatformAdapter.matches() not implemented");
  }

  /** @param {Document} doc @returns {DetectResult} */
  detect(_doc) {
    throw new Error("PlatformAdapter.detect() not implemented");
  }

  /**
   * @param {Document} doc
   * @param {object} [options] adapter-specific, e.g. modeOverride
   * @returns {{ doc: object, diagnostics: object }}
   */
  extract(_doc, _options) {
    throw new Error("PlatformAdapter.extract() not implemented");
  }

  /**
   * @returns {{ thoughts: boolean, sideBySide: boolean, variants: boolean,
   *             runSettings: boolean, attachments: boolean, rangeSelection: boolean }}
   */
  getCapabilities() {
    throw new Error("PlatformAdapter.getCapabilities() not implemented");
  }

  /**
   * Selector metadata and counters ONLY — never chat text.
   * @param {Document} _doc
   * @returns {object}
   */
  getDiagnostics(_doc) {
    throw new Error("PlatformAdapter.getDiagnostics() not implemented");
  }
}
