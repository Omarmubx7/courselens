const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { pdfMarkdown, joinItems } = require("../extension/lib/pdf");

test("pages are joined with blank lines and whitespace is collapsed", () => {
  const out = pdfMarkdown(["Hello   world\n\nfoo", "Second page"]);
  assert.equal(out.markdown, "Hello world foo\n\nSecond page");
  assert.equal(out.pages, 2);
  assert.equal(out.truncated, false);
});

test("empty pages are skipped", () => {
  const out = pdfMarkdown(["", "   ", "real text"]);
  assert.equal(out.markdown, "real text");
  assert.equal(out.pages, 1);
});

test("output is capped at maxChars with a truncation flag", () => {
  const out = pdfMarkdown(["a".repeat(100), "b".repeat(100), "c".repeat(100)], { maxChars: 150 });
  assert.equal(out.truncated, true);
  assert.ok(out.markdown.length <= 150 + 1);
  assert.equal(out.pages, 2);
});

test("end-to-end: extracts text from a real PDF through HTPdf.extractPdf", async () => {
  const bytes = fs.readFileSync(path.join(__dirname, "fixtures", "hello.pdf"));
  globalThis.chrome = { runtime: { getURL: (p) => path.join(__dirname, "..", "extension", p) } };
  globalThis.pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
  const src = fs.readFileSync(path.join(__dirname, "..", "extension", "lib", "pdf.js"), "utf8");
  new Function(src)(); // registers globalThis.HTPdf in this test process
  const out = await globalThis.HTPdf.extractPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  assert.match(out.markdown, /Hello HTU PDF test/);
  assert.equal(out.pageCount, 1);
  delete globalThis.chrome;
  delete globalThis.pdfjsLib;
  delete globalThis.HTPdf;
});

test("PDF pieces that touch join into one word; real gaps and new lines keep a space", () => {
  const it = (str, x, w, y = 700, eol = false) => ({ str, transform: [12, 0, 0, 12, x, y], width: w, hasEOL: eol });
  const items = [
    it("data scien", 100, 60), it("ce", 160, 12),          // touching: "science"
    it("is", 176, 10),                                       // 4pt gap at 12pt font: space
    it("useful", 100, 36, 680),                              // next line: space
    it("", 0, 0, 680, true), it("Next", 100, 24, 660),
  ];
  assert.equal(joinItems(items), "data science is useful Next");
});

test("pages with almost no text are reported as likely pictures", () => {
  const { thin } = require("../extension/lib/pdf");
  assert.deepEqual(thin(["Title", "x".repeat(80), "Class Diagram", ""]), [3, 4]);
});
