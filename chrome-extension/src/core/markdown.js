/*
 * AiLogHelper core: DOM -> Markdown for an already cleaned *clone* of an answer.
 *
 * Adapters first replace site-specific widgets (formulas, code blocks, media)
 * with <pre data-language> or <ailh-verbatim> nodes; this module only knows
 * generic HTML. Output is assembled block by block, never post-processed with
 * global regexps, so code indentation and blank lines inside fences survive.
 */
(function (root) {
  "use strict";

  const ns = (root.AiLogHelper = root.AiLogHelper || {});

  const VERBATIM = "ailh-verbatim";
  const BLOCK_TAGS = new Set([
    "address", "article", "aside", "blockquote", "dd", "details", "div", "dl", "dt", "figcaption", "figure",
    "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "p", "pre",
    "section", "table", "tbody", "thead", "tr", "ul"
  ]);

  // A piece of output that must be emitted exactly as given (TeX, placeholders).
  function verbatim(doc, text, block) {
    const element = doc.createElement(VERBATIM);
    element.textContent = text;
    if (block) {
      element.setAttribute("data-block", "1");
    }
    return element;
  }

  function isBlock(element) {
    if (element.localName === VERBATIM) {
      return element.hasAttribute("data-block");
    }
    return BLOCK_TAGS.has(element.localName) || Array.from(element.children).some(isBlock);
  }

  function collapse(value) {
    return value.replace(/[ \t\r\n\f]+/g, " ");
  }

  function appendText(out, piece) {
    if (piece.startsWith(" ") && (!out || out.endsWith(" ") || out.endsWith("\n"))) {
      return out + piece.slice(1);
    }
    return out + piece;
  }

  function tidy(inline) {
    return inline.replace(/ +\n/g, "\n").replace(/\n +/g, "\n").replace(/^[ \n]+|[ \n]+$/g, "");
  }

  function fence(code, language) {
    const longest = Math.max(0, ...Array.from(code.matchAll(/`{3,}/g), (match) => match[0].length));
    const ticks = "`".repeat(Math.max(3, longest + 1));
    return `${ticks}${language || ""}\n${code}\n${ticks}`;
  }

  function inlineCode(value) {
    const code = value.replace(/\r?\n/g, " ");
    if (!code.trim()) {
      return code;
    }
    const longest = Math.max(0, ...Array.from(code.matchAll(/`+/g), (match) => match[0].length));
    const ticks = "`".repeat(longest + 1);
    const pad = code.startsWith("`") || code.endsWith("`") ? " " : "";
    return `${ticks}${pad}${code}${pad}${ticks}`;
  }

  function wrap(inner, marker) {
    const [, before, body, after] = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
    return body ? `${before}${marker}${body}${marker}${after}` : inner;
  }

  function inlineContent(node) {
    let out = "";
    node.childNodes.forEach((child) => {
      if (child.nodeType === 3) {
        out = appendText(out, collapse(child.data));
      } else if (child.nodeType === 1) {
        out = child.localName === "br" ? `${out}\n` : out + renderInline(child);
      }
    });
    return out;
  }

  function renderInline(element) {
    switch (element.localName) {
      case VERBATIM:
        return element.textContent;
      case "strong":
      case "b":
        return wrap(inlineContent(element), "**");
      case "em":
      case "i":
        return wrap(inlineContent(element), "*");
      case "del":
      case "s":
      case "strike":
        return wrap(inlineContent(element), "~~");
      case "code":
        return inlineCode(element.textContent);
      case "a": {
        const href = element.getAttribute("href") || "";
        const label = inlineContent(element);
        return /^https?:\/\//i.test(href) && label.trim() ? `[${label.trim()}](${href})` : label;
      }
      default:
        return inlineContent(element);
    }
  }

  function renderBlocks(node) {
    const blocks = [];
    let inline = "";
    const flush = () => {
      const text = tidy(inline);
      if (text) {
        blocks.push(text);
      }
      inline = "";
    };

    node.childNodes.forEach((child) => {
      if (child.nodeType === 3) {
        inline = appendText(inline, collapse(child.data));
      } else if (child.nodeType === 1) {
        if (child.localName === "br") {
          inline += "\n";
        } else if (isBlock(child)) {
          flush();
          blocks.push(...renderBlock(child).filter(Boolean));
        } else {
          inline += renderInline(child);
        }
      }
    });
    flush();
    return blocks;
  }

  function renderList(list) {
    const ordered = list.localName === "ol";
    let number = Number.parseInt(list.getAttribute("start") || "1", 10) || 1;
    const items = [];

    Array.from(list.children).forEach((child) => {
      const blocks = child.localName === "li" ? renderBlocks(child) : renderBlock(child);
      const body = blocks.reduce((acc, block) => {
        if (!acc) {
          return block;
        }
        return acc + (/^(\s*)([-*]|\d+\.) /.test(block) ? "\n" : "\n\n") + block;
      }, "");

      if (child.localName !== "li") {
        // Some renderers put a nested list directly inside a list.
        items.push(body.split("\n").map((line) => (line ? `  ${line}` : line)).join("\n"));
        return;
      }

      const marker = ordered ? `${number++}. ` : "- ";
      const indent = " ".repeat(marker.length);
      const lines = body.split("\n");
      items.push(marker + lines.map((line, i) => (i && line ? indent + line : line)).join("\n"));
    });

    return items.filter(Boolean).join("\n");
  }

  function renderTable(table) {
    const rows = Array.from(table.querySelectorAll("tr")).filter((row) => row.closest("table") === table);
    const cells = rows.map((row) =>
      Array.from(row.children)
        .filter((cell) => cell.localName === "td" || cell.localName === "th")
        .map((cell) => renderBlocks(cell).join("\n").replace(/\n+/g, "<br>").replace(/\|/g, "\\|"))
    );
    const width = Math.max(0, ...cells.map((row) => row.length));
    if (!width) {
      return "";
    }
    const line = (row) => `| ${Array.from({ length: width }, (_, i) => row[i] || "").join(" | ")} |`;
    return [line(cells[0]), line(Array.from({ length: width }, () => "---")), ...cells.slice(1).map(line)].join("\n");
  }

  function renderPre(pre) {
    const code = pre.textContent.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    const className = pre.querySelector("code")?.getAttribute("class") || "";
    const language = pre.getAttribute("data-language") || className.match(/language-([\w+#.-]+)/)?.[1] || "";
    return code.trim() ? fence(code, language) : "";
  }

  function renderBlock(element) {
    const tag = element.localName;
    if (tag === VERBATIM) {
      return [element.textContent];
    }
    if (/^h[1-6]$/.test(tag)) {
      const title = tidy(inlineContent(element));
      return title ? [`${"#".repeat(Number(tag[1]))} ${title}`] : [];
    }
    if (tag === "pre") {
      return [renderPre(element)];
    }
    if (tag === "ul" || tag === "ol") {
      return [renderList(element)];
    }
    if (tag === "table") {
      return [renderTable(element)];
    }
    if (tag === "hr") {
      return ["---"];
    }
    if (tag === "blockquote") {
      const quoted = renderBlocks(element).join("\n\n");
      return quoted ? [quoted.split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n")] : [];
    }
    return renderBlocks(element);
  }

  function toMarkdown(element) {
    const special = /^(pre|ul|ol|table|blockquote|h[1-6]|ailh-verbatim)$/.test(element.localName);
    const blocks = special ? renderBlock(element) : renderBlocks(element);
    return blocks.filter(Boolean).join("\n\n");
  }

  ns.markdown = { toMarkdown, verbatim, fence };
})(globalThis);
