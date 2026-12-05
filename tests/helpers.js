const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, "updates", "config.json"), "utf8"));

function load(url, sample) {
  const html = fs.readFileSync(path.join(ROOT, "samples", sample), "utf8");
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  const w = dom.window;
  w.chrome = { runtime: { getURL: (p) => p, onMessage: { addListener() {} } } };
  w.eval(fs.readFileSync(path.join(ROOT, "extension", "lib", "html2md.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(ROOT, "extension", "content", "extract.js"), "utf8"));
  return { dom, w };
}

function extract(w, url) {
  return w.HTUBridge.extractFrom(w.document, CFG, url, w.htmlToMd, { baseUrl: url });
}

function fromHtml(url, body) {
  const dom = new JSDOM(body, { url, runScripts: "outside-only" });
  const w = dom.window;
  w.chrome = { runtime: { getURL: (p) => p, onMessage: { addListener() {} } } };
  w.eval(fs.readFileSync(path.join(ROOT, "extension", "lib", "html2md.js"), "utf8"));
  w.eval(fs.readFileSync(path.join(ROOT, "extension", "content", "extract.js"), "utf8"));
  return { w, extract: () => extract(w, url) };
}

module.exports = { load, extract, fromHtml, CFG, ROOT };
