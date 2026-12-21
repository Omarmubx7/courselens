const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, "updates", "config.json"), "utf8"));

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function makeDom(url, html, extra) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  const w = dom.window;
  w.chrome = { runtime: { getURL: (p) => p, onMessage: { addListener() {} } } };
  w.eval(read("extension/lib/html2md.js"));
  w.eval(read("extension/content/extract.js"));
  (extra || []).forEach((f) => w.eval(read(f)));
  return { dom, w };
}

function load(url, sample, extra) {
  return makeDom(url, read("samples/" + sample), extra);
}

function extract(w, url) {
  return w.CourseLens.extractFrom(w.document, CFG, url, w.htmlToMd, { baseUrl: url });
}

function fromHtml(url, body) {
  const { w } = makeDom(url, body);
  return { w, extract: () => extract(w, url) };
}

module.exports = { load, extract, fromHtml, makeDom, read, CFG, ROOT };
