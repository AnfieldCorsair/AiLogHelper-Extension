// Reproducible MV3 build: bundles src/ into dist/ and copies static assets.
// Run: npm run build   ->   dist/ is a loadable "Load unpacked" extension.

import { cp, mkdir, rm } from "node:fs/promises";
import { build } from "esbuild";

const shared = {
  bundle: true,
  format: "iife",
  target: "chrome110",
  legalComments: "none",
  logLevel: "info"
};

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

await build({
  ...shared,
  entryPoints: ["src/content.js"],
  outfile: "dist/content.js"
});

await build({
  ...shared,
  entryPoints: ["src/background/service-worker.js"],
  outfile: "dist/background.js"
});

await cp("manifest.json", "dist/manifest.json");
await cp("content.css", "dist/content.css");
await cp("lib", "dist/lib", { recursive: true });
await cp("icons", "dist/icons", { recursive: true });
// Raw IIFE scripts for the Google AI Studio / Gemini content-script blocks.
await cp("src", "dist/src", { recursive: true });

console.log("[build] dist/ ready for Load unpacked.");
