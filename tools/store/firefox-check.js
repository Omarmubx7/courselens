// Firefox smoke test: installs the built Firefox package into a throwaway
// profile of Firefox Developer Edition (or Nightly), opens the popup, Profile
// and helper-setup pages over WebDriver BiDi, and checks they work with no
// extension errors. Never touches your own Firefox profile.
// Run: npm run package && npm run firefox-check   (screenshots in dist/firefox-check/)
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "extension", "manifest.json"), "utf8")).version;
const XPI = path.join(ROOT, "dist", "courselens-" + version + "-firefox.xpi");
const FX = [process.env.FIREFOX,
  "C:/Program Files/Firefox Developer Edition/firefox.exe",
  "C:/Program Files/Firefox Nightly/firefox.exe",
  "/Applications/Firefox Developer Edition.app/Contents/MacOS/firefox",
  "/usr/bin/firefox-developer-edition"].filter(Boolean).find((f) => fs.existsSync(f));
if (!FX) { console.error("Firefox Developer Edition not found (set FIREFOX=<path>)."); process.exit(1); }
if (!fs.existsSync(XPI)) { console.error("Build first: npm run package (missing " + path.relative(ROOT, XPI) + ")"); process.exit(1); }

const UUID = "11111111-2222-3333-4444-555555555555";
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "htu-fx-"));
fs.mkdirSync(path.join(profile, "extensions"));
fs.copyFileSync(XPI, path.join(profile, "extensions", "htu-bridge@htu-bridge.xpi"));
fs.writeFileSync(path.join(profile, "user.js"), [
  ["xpinstall.signatures.required", false], ["extensions.autoDisableScopes", 0], ["extensions.enabledScopes", 15],
  ["extensions.webextensions.uuids", JSON.stringify({ "htu-bridge@htu-bridge": UUID })],
  ["extensions.logging.enabled", true], ["browser.dom.window.dump.enabled", true],
  ["devtools.console.stdout.chrome", true], ["devtools.console.stdout.content", true],
  ["browser.shell.checkDefaultBrowser", false], ["browser.startup.homepage_override.mstone", "ignore"],
  ["datareporting.policy.dataSubmissionEnabled", false], ["toolkit.telemetry.enabled", false], ["app.update.enabled", false],
].map(([k, v]) => "user_pref(" + JSON.stringify(k) + ", " + JSON.stringify(v) + ");").join("\n") + "\n");
const outDir = path.join(ROOT, "dist", "firefox-check");
fs.mkdirSync(outDir, { recursive: true });
const BASE = "moz-extension://" + UUID + "/";
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const fx = spawn(FX, ["-no-remote", "-profile", profile, "-headless", "--remote-debugging-port=" + PORT, "about:blank"], { env: Object.assign({}, process.env, { MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" }), stdio: ["ignore", "pipe", "pipe"] });
let log = "";
fx.stdout.on("data", (d) => (log += d));
fx.stderr.on("data", (d) => (log += d));

let ws, nextId = 1;
const pending = new Map();
function send(method, params) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => pending.set(id, { res, rej }));
}

// One deflated file in a zip, enough to stand in for an Office document.
function tinyZip(name, text) {
  const n = Buffer.from(name), data = require("zlib").deflateRawSync(Buffer.from(text));
  const local = Buffer.alloc(30), dir = Buffer.alloc(46), end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt16LE(n.length, 26);
  dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(data.length, 20); dir.writeUInt16LE(n.length, 28);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(30 + n.length + data.length, 16);
  return Buffer.concat([local, n, data, dir, n, end]);
}

async function evalIn(context, expr) {
  const r = await send("script.evaluate", { expression: expr, target: { context }, awaitPromise: true, resultOwnership: "none" });
  if (r.type === "exception") return "EXCEPTION: " + JSON.stringify(r.exceptionDetails && r.exceptionDetails.text);
  const flat = (v) => !v || typeof v !== "object" ? v
    : v.type === "object" ? Object.fromEntries(v.value.map(([k, x]) => [k, flat(x)]))
    : v.type === "array" ? v.value.map(flat) : ("value" in v ? v.value : v.type);
  return flat(r.result);
}

(async () => {
  for (let i = 0; i < 90 && !/WebDriver BiDi listening/.test(log); i++) await sleep(500);
  if (!/WebDriver BiDi listening/.test(log)) throw new Error("Firefox did not start remote control");
  ws = new WebSocket("ws://127.0.0.1:" + PORT + "/session");
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      msg.type === "error" ? p.rej(new Error(msg.error + ": " + msg.message)) : p.res(msg.result);
    }
  };
  await send("session.new", { capabilities: {} });
  const tree = await send("browsingContext.getTree", {});
  let ctx = tree.contexts[0].context;
  await send("browsingContext.setViewport", { context: ctx, viewport: { width: 372, height: 760 } });
  const report = {};

  // BiDi may not navigate to moz-extension:// itself; the browser window (chrome
  // scope, allowed by --remote-allow-system-access) can, like a user typing it.
  const chromeTree = await send("browsingContext.getTree", { "moz:scope": "chrome" });
  const win = chromeTree.contexts[0].context;
  async function open(page, wait) {
    await send("script.evaluate", { expression: `openTrustedLinkIn(${JSON.stringify(BASE + page)}, "current")`, target: { context: win }, awaitPromise: false });
    await sleep(wait || 1500);
    const t = await send("browsingContext.getTree", {});
    const hit = t.contexts.find((c) => c.url.startsWith(BASE + page));
    if (!hit) throw new Error("page did not open: " + page + " (tabs: " + t.contexts.map((c) => c.url).join(", ") + ")");
    ctx = hit.context;
  }
  async function shot(name) {
    const s = await send("browsingContext.captureScreenshot", { context: ctx });
    fs.writeFileSync(path.join(outDir, name), Buffer.from(s.data, "base64"));
  }

  // Popup
  await open("popup/popup.html", 2500);
  report.popup = await evalIn(ctx, `(async () => ({
    chrome: typeof chrome, browser: typeof browser,
    heroTitle: document.getElementById("heroTitle").textContent,
    go: document.getElementById("go").textContent,
    status: document.getElementById("s").textContent,
    hasAccess: await chrome.permissions.contains({ origins: ["https://elearning.htu.edu.jo/*", "https://sis.htu.edu.jo/*"] }),
    swAnswers: JSON.stringify(await chrome.runtime.sendMessage({ action: "crawlGet", courseId: "1" })),
    planner: typeof HTPlanner, bundle: typeof HTBundle,
    pack: (await (await fetch(chrome.runtime.getURL("packs/htu-core.md"))).text()).slice(0, 40),
  }))()`);
  await shot("fx-popup-live.png");

  // Firefox reads PDFs in the background page (pdf.js can't run in its content
  // scripts): send a real PDF there exactly as the crawl does.
  const pdfB64 = fs.readFileSync(path.join(ROOT, "tests", "fixtures", "hello.pdf")).toString("base64");
  report.pdf = await evalIn(ctx, `(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(pdfB64)}), (c) => c.charCodeAt(0));
    const r = await chrome.runtime.sendMessage({ action: "fileExtract", kind: "pdf", bytes });
    return r && r.error ? "ERROR: " + r.error : (r.markdown || "").slice(0, 80);
  })()`);

  // Word files are read in the background there too (a tiny real .docx).
  const docx = tinyZip("word/document.xml", "<w:p><w:r><w:t>Hello HTU Word test</w:t></w:r></w:p>").toString("base64");
  report.docx = await evalIn(ctx, `(async () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(docx)}), (c) => c.charCodeAt(0));
    const r = await chrome.runtime.sendMessage({ action: "fileExtract", kind: "docx", bytes });
    return r && r.error ? "ERROR: " + r.error : r.markdown;
  })()`);

  // Setup page: answer every question, as a new student would
  await open("setup/index.html");
  await shot("fx-setup-1-name.png");
  report.setup = await evalIn(ctx, `(async () => {
    const wait = () => new Promise((r) => setTimeout(r, 1200));
    const title = () => document.querySelector("h1").textContent;
    const seen = [title()];
    for (const text of ["Lina", "Cyber Security"]) {
      document.getElementById("answer").value = text;
      document.getElementById("answer").form.requestSubmit();
      await wait(); seen.push(title());
    }
    // Their eLearning address: left empty, HTU stays.
    document.querySelector("form").requestSubmit();
    await wait(); seen.push(title());
    // Several AIs can be picked, so that screen waits for Next; language moves on by itself.
    document.querySelector('[data-value="claude"]').click();
    document.getElementById("next").click();
    await wait(); seen.push(title());
    document.querySelector('[data-value="English"]').click();
    await wait(); seen.push(title());
    const { profile } = await chrome.storage.sync.get("profile");
    const install = document.getElementById("install");
    return { seen, profile, id: chrome.runtime.id, install: !!install && !install.disabled };
  })()`);
  await new Promise((r) => setTimeout(r, 800));
  await shot("fx-setup-2-install.png");
  report.done = await evalIn(ctx, `(async () => {
    document.getElementById("next").click();
    await new Promise((r) => setTimeout(r, 1200));
    return (await chrome.storage.local.get("onboarded")).onboarded;
  })()`);
  await shot("fx-setup-3-done.png");
  await evalIn(ctx, `document.getElementById("settings").click()`);
  await new Promise((r) => setTimeout(r, 800));
  report.home = await evalIn(ctx, `document.querySelector("h1").textContent`);
  await shot("fx-setup-4-settings.png");
  await evalIn(ctx, `document.getElementById("uiLang").click()`);
  await shot("fx-setup-5-settings-ar.png");
  await evalIn(ctx, `document.getElementById("edit-ai").click()`);
  await new Promise((r) => setTimeout(r, 1200));
  await shot("fx-setup-6-ai-ar.png");

  console.log(JSON.stringify(report, null, 2));
  try { await send("session.end", {}); } catch (e) {}
  ws.close();
  fx.kill();
  const errs = log.split(/\r?\n/).filter((l) => /moz-extension|htu|HTU|background|sw\.js/i.test(l) && /error|exception|warn|fail/i.test(l));
  const p = report.popup || {};
  const problems = [];
  if (p.chrome !== "object") problems.push("extension API missing in popup");
  if (p.hasAccess !== true) problems.push("HTU site access not granted");
  if (/EXCEPTION/.test(String(p.swAnswers))) problems.push("background did not answer: " + p.swAnswers);
  if (!/^<!-- pack: htu-core/.test(String(p.pack))) problems.push("context pack not readable");
  const st = report.setup || {};
  if (st.id !== "htu-bridge@htu-bridge") problems.push("wrong add-on id");
  if (!st.profile || st.profile.name !== "Lina" || st.profile.ai !== "claude" || report.done !== true) problems.push("setup did not save the answers: " + JSON.stringify(st));
  if (!/Lina/.test(String(report.home))) problems.push("settings list did not open: " + report.home);
  if (!report.pdf || /ERROR|EXCEPTION/.test(String(report.pdf))) problems.push("background PDF reading failed: " + report.pdf);
  if (!/Hello HTU Word test/.test(String(report.docx))) problems.push("background Word reading failed: " + report.docx);
  if (errs.length) problems.push("extension errors in Firefox log:\n" + errs.join("\n"));
  await sleep(500);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  console.log(problems.length ? "FIREFOX CHECK FAILED:\n- " + problems.join("\n- ") : "Firefox check passed (screenshots in dist/firefox-check/).");
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error("FAILED:", e.message); console.log(log.slice(-3000)); fx.kill(); process.exit(1); });
