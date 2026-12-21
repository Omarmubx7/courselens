// Copies pdf.js from node_modules into extension/vendor/pdfjs/.
// Run after changing the pdfjs-dist version: node tools/vendor-pdfjs.js
// pdf.js ships as a module only; content scripts can't load one, so the main
// file is wrapped into a plain script (globalThis.pdfjsLib). The worker is a
// straight copy of the published file.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const FROM = path.join(ROOT, "node_modules", "pdfjs-dist");
const TO = path.join(ROOT, "extension", "vendor", "pdfjs");

(async () => {
  const { build } = await import("rolldown");
  fs.rmSync(TO, { recursive: true, force: true });
  fs.mkdirSync(TO, { recursive: true });
  await build({
    input: path.join(FROM, "legacy", "build", "pdf.mjs"),
    output: { file: path.join(TO, "pdf.min.js"), format: "iife", name: "pdfjsLib", minify: true },
  });
  fs.copyFileSync(path.join(FROM, "legacy", "build", "pdf.worker.min.mjs"), path.join(TO, "pdf.worker.min.mjs"));
  fs.cpSync(path.join(FROM, "standard_fonts"), path.join(TO, "standard_fonts"), { recursive: true });
  fs.copyFileSync(path.join(FROM, "LICENSE"), path.join(TO, "LICENSE"));
  console.log("vendored pdf.js " + require(path.join(FROM, "package.json")).version);
})();
