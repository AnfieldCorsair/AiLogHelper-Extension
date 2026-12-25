"use strict";

// adapter-registry.js is the single declaration of supported non-Arena sites;
// manifest.json must load the same match patterns. The Arena exporter
// (src/content.js) predates the adapter contract and is checked separately.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const extRoot = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, "manifest.json"), "utf8"));
const registryPath = path.join(extRoot, "src/adapters/adapter-registry.js");

function loadRegistry() {
  // The registry is an IIFE attaching to globalThis; start every test clean.
  delete globalThis.AiLogHelper;
  delete require.cache[require.resolve(registryPath)];
  require(registryPath);
  return globalThis.AiLogHelper.registry;
}

function googleBlocks() {
  return manifest.content_scripts.filter((entry) =>
    entry.matches.some((match) => match.includes("google.com"))
  );
}

test("every declared platform has a manifest content_scripts block", () => {
  const registry = loadRegistry();
  assert.ok(registry.PLATFORMS.length >= 2, "AI Studio and Gemini are declared");
  for (const platform of registry.PLATFORMS) {
    const block = manifest.content_scripts.find((entry) => entry.matches.includes(platform.match));
    assert.ok(block, `manifest has a content_scripts block for ${platform.id} (${platform.match})`);
  }
});

test("every Google content_scripts block is a declared platform", () => {
  const registry = loadRegistry();
  const declared = new Set(registry.PLATFORMS.map((platform) => platform.match));
  const blocks = googleBlocks();
  assert.ok(blocks.length >= 2, "AI Studio and Gemini blocks exist");
  for (const block of blocks) {
    for (const match of block.matches) {
      if (match.includes("google.com")) {
        assert.ok(declared.has(match), `${match} is declared in adapter-registry PLATFORMS`);
      }
    }
  }
});

test("hostMatches accepts only exact https hosts", () => {
  const registry = loadRegistry();
  assert.equal(registry.hostMatches("aistudio", "https://aistudio.google.com/prompts/abc"), true);
  assert.equal(registry.hostMatches("gemini", "https://gemini.google.com/app"), true);
  assert.equal(registry.hostMatches("aistudio", "http://aistudio.google.com/x"), false);
  assert.equal(registry.hostMatches("aistudio", "https://evil.example/aistudio.google.com"), false);
  assert.equal(registry.hostMatches("aistudio", "https://aistudio.google.com.evil.example/x"), false);
  assert.equal(registry.hostMatches("unknown", "https://aistudio.google.com/x"), false);
  assert.equal(registry.hostMatches("aistudio", null), false);
});

test("register rejects adapters that are not declared in PLATFORMS", () => {
  const registry = loadRegistry();
  assert.throws(() => registry.register({ id: "chatgpt" }), /not declared/);
  const stub = { id: "aistudio", matchesUrl: () => false };
  assert.equal(registry.register(stub), stub);
  assert.equal(registry.get("aistudio"), stub);
  assert.equal(registry.findByUrl("https://gemini.google.com/app"), null);
});

test("every script and stylesheet referenced by content_scripts exists", () => {
  // content.js for the Arena block is produced by the build into dist/.
  const buildArtifacts = new Set(["content.js"]);
  for (const [index, block] of manifest.content_scripts.entries()) {
    for (const file of block.js) {
      if (buildArtifacts.has(file)) {
        assert.ok(
          fs.existsSync(path.join(extRoot, "dist", file)),
          `content_scripts[${index}] build artifact exists in dist/: ${file} (run npm run build)`
        );
        continue;
      }
      assert.ok(fs.existsSync(path.join(extRoot, file)), `content_scripts[${index}] exists: ${file}`);
    }
    for (const file of block.css || []) {
      assert.ok(fs.existsSync(path.join(extRoot, file)), `content_scripts[${index}] css exists: ${file}`);
    }
  }
});

test("Google blocks load the shared core before adapter code", () => {
  const requiredOrder = [
    "src/core/sha256.js",
    "src/core/ailog.js",
    "src/core/platform-adapter.js",
    "src/adapters/adapter-registry.js",
    "src/core/dom-selectors.js",
    "src/core/markdown.js",
    "src/core/download.js",
    "src/core/panel.js"
  ];
  const blocks = googleBlocks();
  assert.ok(blocks.length >= 2, "AI Studio and Gemini blocks exist");
  for (const block of blocks) {
    let cursor = -1;
    for (const dependency of requiredOrder) {
      const index = block.js.indexOf(dependency);
      assert.ok(index > cursor, `${dependency} present after the previous dependency`);
      cursor = index;
    }
    const adapterIndex = block.js.findIndex(
      (file) => /\/adapters\/(aistudio|gemini)\//.test(file)
    );
    assert.ok(adapterIndex > cursor, "adapter scripts follow the shared core");
    const entryIndex = block.js.findIndex((file) => /\/adapters\/(aistudio|gemini)\/content\.js$/.test(file));
    assert.ok(entryIndex > adapterIndex, "the panel entry point runs last");
  }
});
