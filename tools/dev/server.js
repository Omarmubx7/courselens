// `npm run dev` — instant preview for the popup/options pages.
// Serves extension/ over http with a stubbed chrome.* API and reloads on save.
// Extension-only behavior (content scripts, real crawl) still needs chrome://extensions reload.
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..", "extension");
const PORT = Number(process.env.PORT || 8321);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

const clients = new Set();
const INJECT = '<script src="/__dev/inject.js"></script>';

function serveInject(res) {
  res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
  res.end(fs.readFileSync(path.join(__dirname, "inject.js")));
}

function serveEvents(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write("data: ready\n\n");
  clients.add(res);
  req.on("close", () => clients.delete(res));
}

function handler(req, res) {
  const url = new URL(req.url, "http://localhost");
  let p = decodeURIComponent(url.pathname);
  if (p === "/__dev/inject.js") return serveInject(res);
  if (p === "/__dev/events") return serveEvents(req, res);
  if (p === "/" || p === "/index.html") {
    p = "/index-dev.html";
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(
      '<!doctype html><meta charset="utf-8"><title>CourseLens preview</title>' +
      '<body style="font:15px system-ui;max-width:640px;margin:40px auto"><h2>CourseLens — dev preview</h2>' +
      '<p>These pages run with a stubbed <code>chrome.*</code> API and sample data.</p>' +
      '<ul><li><a href="/popup/popup.html">Popup</a></li><li><a href="/setup/index.html">Setup page</a></li></ul>' +
      '<p style="color:#666">Edit any file in <code>extension/</code> — the tab reloads by itself.</p></body>'
    );
  }
  if (p.includes("..")) { res.writeHead(403); return res.end("nope"); }
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("not found: " + p); }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    if (path.extname(file).toLowerCase() === ".html") {
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
      return res.end(String(buf).replace("</head>", INJECT + "</head>"));
    }
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(buf);
  });
}

const server = http.createServer(handler);

let timer = null;
function broadcast() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const res of clients) res.write("data: reload\n\n");
    console.log("reload ->", clients.size, "tab(s)");
  }, 120);
}
try {
  fs.watch(ROOT, { recursive: true }, broadcast);
} catch (e) {
  fs.readdir(ROOT, () => {}); // fall back: manual refresh if recursive watch unsupported
  console.warn("fs.watch(recursive) failed; live reload disabled:", e.message);
}

server.listen(PORT, () => {
  console.log("CourseLens dev server: http://localhost:" + PORT + "/");
  console.log("Preview:  http://localhost:" + PORT + "/popup/popup.html");
});
