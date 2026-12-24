/*
 * AiLogHelper core: a small floating panel in a Shadow DOM.
 *
 * Built with createElement/textContent only: Google pages enforce Trusted Types
 * and chat text must never be parsed as HTML.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    .toggle { position: fixed; right: 16px; bottom: 96px; z-index: 2147483646; border: 0; border-radius: 999px;
      padding: 9px 14px; font-size: 13px; font-weight: 600; cursor: pointer; background: #1a73e8; color: #fff;
      box-shadow: 0 2px 10px rgba(0,0,0,.25); }
    .panel { position: fixed; right: 16px; bottom: 144px; z-index: 2147483646; width: 312px; max-width: calc(100vw - 32px);
      max-height: 60vh; overflow: auto; padding: 14px; border-radius: 14px; background: #fff; color: #1f1f1f;
      border: 1px solid #dadce0; box-shadow: 0 8px 28px rgba(0,0,0,.22); font-size: 13px; line-height: 1.4; }
    .panel[hidden] { display: none; }
    .title { font-weight: 700; margin-bottom: 6px; }
    .status { margin: 0 0 10px; color: #5f6368; }
    .status[data-kind="error"] { color: #c5221f; }
    .status[data-kind="ok"] { color: #137333; }
    label { display: flex; gap: 8px; align-items: center; margin: 6px 0; cursor: pointer; }
    button.action, a.action { display: block; width: 100%; margin-top: 8px; padding: 9px 12px; border-radius: 9px;
      border: 1px solid #dadce0; background: #f8f9fa; color: #1f1f1f; font-size: 13px; text-align: center;
      text-decoration: none; cursor: pointer; }
    button.action.primary { background: #1a73e8; border-color: #1a73e8; color: #fff; font-weight: 600; }
    button.action:disabled { opacity: .55; cursor: default; }
    button.action[hidden], a.action[hidden] { display: none; }
    input[type="file"] { display: none; }
    .notes { margin: 10px 0 0; padding-left: 18px; color: #5f6368; }
    .notes:empty { display: none; }
    @media (prefers-color-scheme: dark) {
      .panel { background: #1f1f1f; color: #e8eaed; border-color: #3c4043; }
      .status, .notes { color: #bdc1c6; }
      .status[data-kind="error"] { color: #f28b82; }
      .status[data-kind="ok"] { color: #81c995; }
      button.action, a.action { background: #2d2e30; border-color: #3c4043; color: #e8eaed; }
    }
  `;

  function applyStyles(shadow, doc) {
    try {
      const sheet = new doc.defaultView.CSSStyleSheet();
      sheet.replaceSync(CSS);
      shadow.adoptedStyleSheets = [sheet];
    } catch {
      const style = doc.createElement("style");
      style.textContent = CSS;
      shadow.appendChild(style);
    }
  }

  function createPanel(doc, { title, onOpen }) {
    const make = (tag, className, text) => {
      const element = doc.createElement(tag);
      if (className) {
        element.className = className;
      }
      if (text) {
        element.textContent = text;
      }
      return element;
    };

    const host = make("div");
    host.setAttribute("data-ailoghelper", "panel");
    const shadow = host.attachShadow({ mode: "open" });
    applyStyles(shadow, doc);

    const toggle = make("button", "toggle", "AiLog");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    const panel = make("div", "panel");
    panel.hidden = true;
    const status = make("p", "status");
    status.setAttribute("role", "status");
    const body = make("div");
    const notes = make("ul", "notes");
    panel.append(make("div", "title", title), status, body, notes);
    shadow.append(panel, toggle);

    toggle.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden) {
        onOpen?.();
      }
    });

    const parent = doc.body || doc.documentElement;
    parent.appendChild(host);
    // Single-page apps may re-render the body: put the panel back.
    new doc.defaultView.MutationObserver(() => {
      if (!host.isConnected) {
        parent.appendChild(host);
      }
    }).observe(parent, { childList: true });

    return {
      host,
      setStatus(text, kind) {
        status.textContent = text;
        status.dataset.kind = kind || "";
      },
      setNotes(items) {
        notes.replaceChildren(...(items || []).map((item) => make("li", "", item)));
      },
      addButton(label, handler, { primary = false } = {}) {
        const button = make("button", primary ? "action primary" : "action", label);
        button.type = "button";
        button.addEventListener("click", () => handler(button));
        body.appendChild(button);
        return button;
      },
      addCheckbox(label, checked) {
        const wrapper = make("label");
        const input = make("input");
        input.type = "checkbox";
        input.checked = checked;
        wrapper.append(input, make("span", "", label));
        body.appendChild(wrapper);
        return input;
      },
      addLink(label) {
        const link = make("a", "action", label);
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.hidden = true;
        body.appendChild(link);
        return link;
      },
      // No `accept` attribute: AI Studio files from Drive often have no extension.
      addFileButton(label, onFile) {
        const input = make("input");
        input.type = "file";
        const button = make("button", "action primary", label);
        button.type = "button";
        button.addEventListener("click", () => input.click());
        input.addEventListener("change", () => {
          const file = input.files?.[0];
          if (file) {
            onFile(file);
          }
          input.value = "";
        });
        body.append(button, input);
        return { button, input };
      }
    };
  }

  ns.createPanel = createPanel;
})(globalThis);
