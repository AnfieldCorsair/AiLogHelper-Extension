// Cross-platform static checks (Node, replaces the old static-checks.ps1).
//
// Verifies: valid manifest with minimal permissions, Privacy-First invariants
// (no network, no eval), legacy behavior markers, Shadow DOM styles, layering
// rules (exporters never touch the DOM) and — when present — the dist build.
//
// Run: npm run static-checks

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;

function pass(message) {
  console.log(`  ok  ${message}`);
}

function fail(message) {
  failures += 1;
  console.error(` FAIL ${message}`);
}

function assert(condition, message) {
  if (condition) {
    pass(message);
  } else {
    fail(message);
  }
}

function read(relative) {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

function listJsFiles(dir, prefix = "") {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];

  entries.forEach((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listJsFiles(abs, rel));
    } else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      files.push({ rel, abs });
    }
  });

  return files;
}

/** Remove comments so prose never triggers code-level checks. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

const srcFiles = listJsFiles(path.join(root, "src"));
const srcCombined = srcFiles.map((file) => fs.readFileSync(file.abs, "utf8")).join("\n");
const srcCode = stripComments(srcCombined);

console.log("\n[1/6] manifest.json");
const manifest = JSON.parse(read("manifest.json"));
assert(manifest.manifest_version === 3, "manifest_version must be 3");
assert(manifest.name === "AiLogHelper Extension", "manifest name is AiLogHelper Extension");
assert(manifest.version === "1.1.0", "manifest version is 1.1.0");
assert(
  JSON.stringify([...manifest.permissions].sort()) === JSON.stringify(["downloads", "scripting", "storage"]),
  "permissions are exactly downloads + scripting + storage"
);
assert(
  JSON.stringify([...manifest.host_permissions].sort()) ===
    JSON.stringify(
      [
        "*://*.arena.ai/*",
        "*://chat.lmsys.org/*",
        "https://aistudio.google.com/*",
        "https://gemini.google.com/*"
      ].sort()
    ),
  "host_permissions cover arena, lmsys, AI Studio and Gemini only"
);
assert(!manifest.web_accessible_resources, "no web_accessible_resources declared");
assert(manifest.background?.service_worker === "background.js", "service worker points at background.js");
const contentScripts = manifest.content_scripts?.[0] || {};
assert(
  JSON.stringify(contentScripts.js) ===
    JSON.stringify(["lib/turndown.js", "lib/html2pdf.bundle.js", "content.js"]),
  "content scripts load local libs before the bundle"
);
assert(
  JSON.stringify(contentScripts.matches) ===
    JSON.stringify(["*://*.arena.ai/*", "*://chat.lmsys.org/*"]),
  "content script matches the two target hosts only"
);
assert(JSON.stringify(contentScripts.css) === JSON.stringify(["content.css"]), "content css is declared");

console.log("\n[2/6] Privacy-First invariants (src/, manifest, content.css)");
const pageSource = srcCombined + read("manifest.json") + read("content.css");
assert(!/\beval\s*\(/.test(srcCode), "no eval()");
assert(!/\bnew Function\s*\(/.test(srcCode), "no new Function()");
assert(!/\bfetch\s*\(/.test(srcCode), "no fetch()");
assert(!/XMLHttpRequest/.test(srcCode), "no XMLHttpRequest");
// createObjectURL is allowed only in the local file-download helper (content
// context, blob is built locally and the URL is revoked); the MV3 service
// worker rule below bans it for the background separately.
const localDownloadFile = "core/download.js";
assert(
  !/URL\.createObjectURL/.test(
    stripComments(
      srcFiles
        .filter((file) => file.rel !== localDownloadFile)
        .map((file) => fs.readFileSync(file.abs, "utf8"))
        .join("\n")
    )
  ),
  "no URL.createObjectURL outside the local download helper"
);
const localDownloadSource = fs.readFileSync(path.join(root, "src/core/download.js"), "utf8");
assert(localDownloadSource.includes("revokeObjectURL"), "local download helper revokes the object URL");
assert(!/connectNative\s*\(/.test(srcCode), "no chrome.runtime.connectNative before the permission exists");
// No URL is ever fetched by the extension (fetch/XHR are banned above); these
// prefixes appear only as match patterns, user-clicked links or attachment
// hrefs written into the exported document.
const EXTERNAL_URL_ALLOWLIST = [
  "https://aistudio.google.com/",
  "https://gemini.google.com/",
  "https://drive.google.com/",
  "https://www.youtube.com/"
];
const referencedUrls = pageSource.match(/https?:\/\/[^\s"'`]+/g) || [];
const unexpectedUrls = referencedUrls.filter(
  (url) => !EXTERNAL_URL_ALLOWLIST.some((prefix) => url.startsWith(prefix))
);
assert(
  unexpectedUrls.length === 0,
  `no external URLs in src/manifest/css${
    unexpectedUrls.length ? ` (unexpected: ${unexpectedUrls.join(", ")})` : ""
  }`
);
const cdnNeedles = ["jsdelivr", "unpkg.com", "cdnjs", "fonts.googleapis", "googletagmanager", "google-analytics"];
assert(
  cdnNeedles.every((needle) => !srcCombined.includes(needle)),
  "no CDN / analytics references"
);

console.log("\n[3/6] legacy behavior markers survived the refactor");
const markers = [
  ['const PREFS_KEY = "arenaExporterPreferencesV2"', "preferences key stays V2"],
  ["saveAs: false", "default saveAs is false (no folder prompts)"],
  ['return "\\n".repeat(9);', "wide spacing produces eight blank lines"],
  ['return "\\n\\n\\n\\n";', "normal spacing produces three blank lines"],
  ["trimPreservingBlankLines", "TXT/MD renderers preserve intentional blank lines"],
  ["html2pdf()", "PDF export uses the local html2pdf renderer"],
  ["PRIMARY_LANGUAGES", "language UI separates primary languages"],
  ["OTHER_LANGUAGES", "language UI exposes secondary languages through Other"],
  ["arena-exporter-lang-select", "Other language dropdown exists"],
  ["data-setting-group", "format-specific setting groups are marked for hiding"],
  ["function detectChatMode", "mode detection is evidence based (detectChatMode)"],
  ["function readModeLabelEvidence", "mode selector label is read as evidence"],
  ["MODE_LABEL_PATTERNS", "mode label keywords live in MODE_LABEL_PATTERNS"],
  ["MODE_OVERRIDE", "manual mode override exists"],
  ['name = "arena-exporter-mode"', "mode override control is rendered"],
  ["modeOverride", "mode override is persisted in preferences"],
  ["collectAssistantAnswerNodes", "direct parser handles answer carousels"],
  ["variantSuffix", "answer variants are labelled in exports"],
  ["hasAssistantAnswers", "export must not silently drop model answers"],
  ["function buildDiagnosticsReport", "diagnostics report is available"],
  ["__arenaExporterInternals", "internals are exposed for diagnostics/tests"],
  ["ailog.schema.v1", "canonical schema id is referenced"],
  ['"AiLogHelper/inbox/"', "inbox folder constant exists for the analyzer channel"],
  ["sha256:", "content hash prefix is part of the contract"]
];
markers.forEach(([needle, message]) => {
  assert(srcCombined.includes(needle), message);
});
assert(!/\beval\s*\(/.test(srcCombined), "no eval() in the extension sources");

console.log("\n[4/6] layering: exporters are DOM-free, adapters are format-free");
const exporterFiles = srcFiles.filter((file) => file.rel.startsWith("exporters/"));
assert(exporterFiles.length >= 8, `found exporter modules (${exporterFiles.length})`);
exporterFiles.forEach((file) => {
  const source = stripComments(fs.readFileSync(file.abs, "utf8"));
  const exempt = file.rel === "exporters/pdf.js";
  if (!exempt) {
    assert(!/document\./.test(source), `${file.rel} has no document. dependency`);
    assert(!/window\./.test(source), `${file.rel} has no window. dependency`);
  }
  assert(
    !/from\s+"[^"]*(adapters|ui)\//.test(source),
    `${file.rel} does not import adapters/ or ui/`
  );
});
srcFiles
  .filter((file) => file.rel.startsWith("adapters/"))
  .forEach((file) => {
    const source = fs.readFileSync(file.abs, "utf8");
    assert(!/from\s+"[^"]*exporters\//.test(source), `${file.rel} does not import exporters/`);
  });

console.log("\n[5/6] background worker + shadow styles");
const backgroundCode = stripComments(
  srcFiles
    .filter((file) => file.rel.startsWith("background/"))
    .map((file) => fs.readFileSync(file.abs, "utf8"))
    .join("\n")
);
assert(backgroundCode.includes("chrome.downloads.download"), "background uses chrome.downloads.download");
assert(!backgroundCode.includes("URL.createObjectURL"), "background has no URL.createObjectURL");
assert(!backgroundCode.includes("new Blob"), "background creates no Blob");
assert(!/\beval\s*\(/.test(backgroundCode), "background has no eval()");

const stylesSource = read("src/ui/styles.js");
assert(stylesSource.includes("@media (max-width: 520px)"), "styles include compact mobile layout rules");
assert(stylesSource.includes("arena-exporter-lang-select"), "styles cover the Other language dropdown");
assert(
  stylesSource.includes("repeat(auto-fit, minmax(min(100%, 170px), 1fr))"),
  "action grid uses adaptive columns"
);
assert(stylesSource.includes('data-uimode="simple"'), "simple/advanced view rules exist");
const hostCss = read("content.css");
assert(hostCss.includes("#arena-exporter-root"), "content.css styles the host element");

console.log("\n[6/6] dist build (when present)");
const distManifestPath = path.join(root, "dist", "manifest.json");
if (fs.existsSync(distManifestPath)) {
  const distManifest = JSON.parse(fs.readFileSync(distManifestPath, "utf8"));
  assert(distManifest.manifest_version === 3, "dist/manifest.json is valid MV3");
  assert(fs.existsSync(path.join(root, "dist", "content.js")), "dist/content.js exists");
  assert(fs.existsSync(path.join(root, "dist", "background.js")), "dist/background.js exists");
  assert(fs.existsSync(path.join(root, "dist", "lib", "turndown.js")), "dist/lib/turndown.js exists");
  assert(fs.existsSync(path.join(root, "dist", "lib", "html2pdf.bundle.js")), "dist/lib/html2pdf.bundle.js exists");

  const distBundle = stripComments(fs.readFileSync(path.join(root, "dist", "content.js"), "utf8"));
  assert(!/\beval\s*\(/.test(distBundle), "dist/content.js contains no eval()");
  assert(!/https?:\/\/[^\s"'`]+/.test(distBundle), "dist/content.js contains no external URLs");
} else {
  console.log("  --  dist/ not built yet, run `npm run build` to include it");
}

console.log("");
if (failures > 0) {
  console.error(`Static checks FAILED: ${failures} problem(s).`);
  process.exit(1);
}

console.log("Static checks passed.");
