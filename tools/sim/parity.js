// Reads the same fake Moodle course with the real extension in Firefox and in a
// Chrome-family browser (Edge or Brave), then compares what each one produced.
// Throwaway profiles; only localhost. The copy it loads is also allowed on
// localhost, which the shipped extension is not.
//   node tools/sim/parity.js
const { spawn } = require("child_process");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.resolve(__dirname, "..", "..");
const EXT = path.join(ROOT, "extension");
const PORT = 8399;
const BASE = "http://localhost:" + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const first = (list) => list.filter(Boolean).find((f) => fs.existsSync(f));
const FIREFOX = first([process.env.FIREFOX, "C:/Program Files/Firefox Developer Edition/firefox.exe", "C:/Program Files/Firefox Nightly/firefox.exe"]);
const CHROMIUM = first([process.env.CHROMIUM, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe"]);

// --- the fake course ----------------------------------------------------------
function tinyZip(name, text) {
  const n = Buffer.from(name), data = zlib.deflateRawSync(Buffer.from(text));
  const local = Buffer.alloc(30), dir = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(n.length, 26);
  dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(data.length, 20); dir.writeUInt16LE(n.length, 28);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(30 + n.length + data.length, 16);
  return Buffer.concat([local, n, data, dir, n, end]);
}
const shell = (title, main, extra) => '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>' + title + "</title></head><body>" +
  (extra || "") + '<header><h1>' + title + '</h1></header><div id="region-main" role="main">' + main + "</div></body></html>";
const POST = "I could not open the lab file for week three of this course";
const activities = [
  { id: 1, module: "page", name: "Week 1 notes" },
  { id: 2, module: "resource", name: "Slides PDF" },
  { id: 3, module: "resource", name: "Word handout" },
  { id: 4, module: "forum", name: "Questions" },
  { id: 5, module: "page", name: "Page with a brief" },
  { id: 6, module: "url", name: "Outside link" },
  { id: 7, module: "page", name: "Arabic page" },
];
const href = (a) => BASE + "/mod/" + a.module + "/view.php?id=" + a.id;
const FILES = {
  "hello.pdf": ["application/pdf", fs.readFileSync(path.join(ROOT, "tests", "fixtures", "hello.pdf"))],
  "handout.docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", tinyZip("word/document.xml", "<w:p><w:r><w:t>Hello from the Word handout</w:t></w:r></w:p>")],
};

function serve(req, res) {
  const url = new URL(req.url, BASE);
  const id = url.searchParams.get("id");
  const html = (body) => { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(body); };
  if (url.pathname === "/login/index.php") return html(shell("Log in", "<form></form>"));
  if (url.pathname === "/course/view.php") res.setHeader("set-cookie", "MoodleSession=sim; Path=/; HttpOnly; SameSite=Lax");
  else if (!/MoodleSession=sim/.test(req.headers.cookie || "") && url.pathname !== "/favicon.ico") {
    res.writeHead(303, { location: BASE + "/login/index.php" });
    return res.end();
  }
  const file = /^\/pluginfile\.php\/.*\/([^/]+)$/.exec(url.pathname);
  if (file && FILES[file[1]]) {
    res.writeHead(200, { "content-type": FILES[file[1]][0], "content-length": FILES[file[1]][1].length });
    return res.end(FILES[file[1]][1]);
  }
  if (url.pathname === "/course/view.php") {
    return html(shell("Sim Course (SIM101)", "<p>Welcome to the course.</p>" + activities.map((a) => '<a href="' + href(a) + '">' + a.name + "</a>").join(" "),
      '<script>var M={cfg:{"sesskey":"abc123","courseId":7}};</script>'));
  }
  if (url.pathname === "/lib/ajax/service.php") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify([{ error: false, data: JSON.stringify({ cm: activities.map((a) => ({ id: a.id, name: a.name, module: a.module, url: href(a) })) }) }]));
  }
  if (url.pathname === "/mod/resource/view.php") {
    res.writeHead(303, { location: BASE + "/pluginfile.php/9/mod_resource/content/1/" + (id === "2" ? "hello.pdf" : "handout.docx") });
    return res.end();
  }
  if (url.pathname === "/mod/forum/view.php") return html(shell("Questions", '<p>Ask here.</p><a href="' + BASE + '/mod/forum/discuss.php?d=11">Lab file</a>'));
  if (url.pathname === "/mod/forum/discuss.php") return html(shell("Lab file", "<p>" + POST + " ... " + POST + " and it says access denied.</p>"));
  if (url.pathname === "/mod/url/view.php") return html(shell("Outside link", '<a href="https://example.com/tutorial">A tutorial</a>'));
  if (url.pathname === "/mod/page/view.php") {
    if (id === "5") return html(shell("Page with a brief", '<p>Read the brief.</p><a href="' + BASE + '/pluginfile.php/9/mod_page/content/1/handout.docx">handout.docx</a>'));
    if (id === "7") return html(shell("صفحة عربية", "<h2>المحاضرة</h2><p>هذا نص عربي للتجربة.</p>"));
    return html(shell("Week 1 notes", "<h2>Routing</h2><ul><li>Static routes</li><li>OSPF</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>"));
  }
  res.writeHead(404); res.end();
}

// --- the extension copies -----------------------------------------------------
function copyExtension(forFirefox) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "htu-parity-"));
  fs.cpSync(EXT, dir, { recursive: true });
  const m = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
  m.host_permissions.push("http://localhost/*");
  m.content_scripts[0].matches.push("http://localhost/*");
  m.web_accessible_resources[0].matches.push("http://localhost/*");
  if (forFirefox) { // the same changes tools/store/package.js makes
    const sw = fs.readFileSync(path.join(EXT, "background", "sw.js"), "utf8");
    const libs = (/importScripts\(([^)]*)\)/.exec(sw)[1].match(/"([^"]+)"/g) || []).map((s) => path.posix.normalize("background/" + s.slice(1, -1)));
    m.background = { scripts: ["vendor/pdfjs/pdf.min.js", "lib/pdf.js", ...libs, "background/sw.js"] };
    m.browser_specific_settings = { gecko: { id: "htu-bridge@htu-bridge", strict_min_version: "140.0", data_collection_permissions: { required: ["none"] } } };
    m.options_ui = { page: m.options_page, open_in_tab: true };
    delete m.options_page;
  }
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(m, null, 2));
  return dir;
}

function socket(url) {
  const ws = new WebSocket(url);
  let next = 1;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    if (msg.type === "error" || msg.error) p.reject(new Error(JSON.stringify(msg.message || msg.error)));
    else p.resolve(msg.result);
  };
  return new Promise((resolve, reject) => {
    ws.onerror = reject;
    ws.onopen = () => resolve({
      close: () => ws.close(),
      send: (method, params, sessionId) => new Promise((res, rej) => {
        const id = next++;
        pending.set(id, { resolve: res, reject: rej });
        ws.send(JSON.stringify({ id, method, params: params || {}, sessionId }));
      }),
    });
  });
}

// Runs inside an extension page: everything the comparison needs, as JSON text.
const READ = `(async () => {
  const d = await chrome.storage.local.get(["crawl:7", "bundle:7"]);
  const c = d["crawl:7"] || {};
  // What "Save debug log" would download.
  if (c.status === "done") await chrome.runtime.sendMessage({ action: "debugFlush" });
  const saved = c.status === "done" ? await HTDebug.save(await chrome.runtime.sendMessage({ action: "debugEnv" })) : "";
  return JSON.stringify({ status: c.status || "", error: c.error || "", bundleError: c.bundleError || "",
    pages: (c.pages || []).map((p) => ({ url: p.source_url, type: p.type, title: p.title, markdown: p.markdown || "", files: (p.files || []).map((f) => f.name + ": " + f.text) })),
    bundle: (d["bundle:7"] || {}).markdown || "", log: await HTDebug.entries(), saved });
})()`;

async function waitForDone(read) {
  let got = {};
  for (let i = 0; i < 80; i++) {
    await sleep(1000);
    got = JSON.parse(await read());
    if (got.status && !["running", "transcribing"].includes(got.status) && got.bundle) break;
  }
  return got;
}

// Nothing is read until the button on the page card is pressed.
const PRESS = `new Promise((done) => { const t = setInterval(() => { const b = document.querySelector("#courselens-progress .go"); if (b) { clearInterval(t); b.click(); done("ok"); } }, 200); })`;

async function inFirefox() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "htu-fx-"));
  const UUID = "11111111-2222-3333-4444-555555555555";
  fs.writeFileSync(path.join(profile, "user.js"), [
    ["extensions.webextensions.uuids", JSON.stringify({ "htu-bridge@htu-bridge": UUID })],
    ["browser.shell.checkDefaultBrowser", false], ["datareporting.policy.dataSubmissionEnabled", false],
    ["toolkit.telemetry.enabled", false], ["app.update.enabled", false],
  ].map(([k, v]) => "user_pref(" + JSON.stringify(k) + ", " + JSON.stringify(v) + ");").join("\n"));
  const fx = spawn(FIREFOX, ["-no-remote", "-profile", profile, "-headless", "--remote-debugging-port=9341", "about:blank"],
    { env: Object.assign({}, process.env, { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" }) });
  let out = "";
  fx.stdout.on("data", (d) => (out += d));
  fx.stderr.on("data", (d) => (out += d));
  try {
    for (let i = 0; i < 90 && !/BiDi listening/.test(out); i++) await sleep(500);
    const ws = await socket("ws://127.0.0.1:9341/session");
    await ws.send("session.new", { capabilities: {} });
    await ws.send("webExtension.install", { extensionData: { type: "path", path: copyExtension(true) } });
    await sleep(1500);
    const chromeWin = (await ws.send("browsingContext.getTree", { "moz:scope": "chrome" })).contexts[0].context;
    let tab;
    const evalIn = async (context, expression) => {
      const r = await ws.send("script.evaluate", { expression, target: { context }, awaitPromise: true });
      if (r.type === "exception") throw new Error(r.exceptionDetails.text);
      return r.result.value;
    };
    await ws.send("script.evaluate", { expression: `openTrustedLinkIn("moz-extension://${UUID}/popup/popup.html", "current")`, target: { context: chromeWin }, awaitPromise: false });
    await sleep(2000);
    // Moving to an extension page changes the tab's id.
    tab = (await ws.send("browsingContext.getTree")).contexts.find((c) => c.url.startsWith("moz-extension://")).context;
    await evalIn(tab, `chrome.storage.local.set({ "debug:on": true }).then(() => "ok")`);
    const course = (await ws.send("browsingContext.create", { type: "tab" })).context;
    await ws.send("browsingContext.activate", { context: course });
    await ws.send("browsingContext.navigate", { context: course, url: BASE + "/course/view.php?id=7", wait: "complete" });
    await evalIn(course, PRESS);
    const got = await waitForDone(() => evalIn(tab, READ));
    ws.close();
    return got;
  } finally { fx.kill(); }
}

async function inChromium() {
  const dir = copyExtension(false);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "htu-cr-"));
  const cr = spawn(CHROMIUM, ["--headless=new", "--remote-debugging-port=9342", "--user-data-dir=" + profile, "--no-first-run",
    "--load-extension=" + dir, "--disable-extensions-except=" + dir, "--disable-features=DisableLoadExtensionCommandLineSwitch", "about:blank"]);
  try {
    let version;
    for (let i = 0; i < 60 && !version; i++) {
      await sleep(500);
      version = await fetch("http://127.0.0.1:9342/json/version").then((r) => r.json()).catch(() => null);
    }
    const ws = await socket(version.webSocketDebuggerUrl);
    let sw;
    for (let i = 0; i < 40 && !sw; i++) {
      await sleep(500);
      sw = (await ws.send("Target.getTargets")).targetInfos.find((t) => t.type === "service_worker" && /background\/sw\.js$/.test(t.url));
    }
    if (!sw) throw new Error("the browser did not load the extension");
    const page = async (url) => {
      const { targetId } = await ws.send("Target.createTarget", { url });
      return (await ws.send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
    };
    const popup = await page(sw.url.replace("background/sw.js", "popup/popup.html"));
    await sleep(2000);
    const evalIn = async (expression) => {
      const r = await ws.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, popup);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
      return r.result.value;
    };
    await evalIn(`chrome.storage.local.set({ "debug:on": true }).then(() => "ok")`);
    const course = await page(BASE + "/course/view.php?id=7");
    await sleep(1000);
    await ws.send("Runtime.evaluate", { expression: PRESS, awaitPromise: true }, course);
    const got = await waitForDone(() => evalIn(READ));
    ws.close();
    return got;
  } finally { cr.kill(); }
}

const steady = (s) => String(s).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "(time)").replace(/^captured_at:.*$/gm, "").replace(/Captured: .*$/gm, "");

(async () => {
  const server = http.createServer(serve).listen(PORT);
  const results = {};
  for (const [name, exe, run] of [["firefox", FIREFOX, inFirefox], ["chromium", CHROMIUM, inChromium]]) {
    if (!exe) { console.log(name + ": browser not found"); continue; }
    try { results[name] = await run(); } catch (e) { console.log(name + " could not run: " + e.message); }
  }
  server.close();
  const outDir = path.join(ROOT, "dist", "parity");
  fs.mkdirSync(outDir, { recursive: true });
  let problems = 0;
  for (const [name, r] of Object.entries(results)) {
    fs.writeFileSync(path.join(outDir, name + ".md"), r.bundle);
    fs.writeFileSync(path.join(outDir, name + "-debug.txt"), r.saved || "");
    if (!/"version"/.test(r.saved || "")) { problems++; console.log(name + ": the debug log could not be saved"); }
    const bad = r.log.filter((e) => /error|fail/i.test(e.ev));
    console.log(name + ": status=" + r.status + " pages=" + r.pages.length + " bundleChars=" + r.bundle.length + " logEntries=" + r.log.length + " errors=" + bad.length + (r.error ? " " + r.error : "") + (r.bundleError ? " " + r.bundleError : ""));
    bad.slice(0, 8).forEach((e) => console.log("   " + JSON.stringify(e)));
    if (r.status !== "done") problems++;
  }
  const { firefox: a, chromium: b } = results;
  if (a && b) {
    const urls = [...new Set(a.pages.concat(b.pages).map((p) => p.url))];
    for (const url of urls) {
      const x = a.pages.find((p) => p.url === url), y = b.pages.find((p) => p.url === url);
      if (x && y && steady(JSON.stringify(x)) === steady(JSON.stringify(y))) continue;
      problems++;
      console.log("DIFFERENT " + url + "\n  firefox:  " + JSON.stringify(x).slice(0, 500) + "\n  chromium: " + JSON.stringify(y).slice(0, 500));
    }
    const same = steady(a.bundle) === steady(b.bundle);
    if (!same) problems++;
    console.log("course files identical: " + same);
  } else problems++;
  console.log(problems ? "PARITY: " + problems + " problem(s)" : "PARITY: Firefox and Chromium produced the same course");
  process.exit(problems ? 1 : 0);
})();
