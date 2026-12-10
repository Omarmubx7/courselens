// Click tests for the buttons outside the popup: Profile (options) page,
// transcript-helper install page, and the SIS "Search many courses" panel.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { load } = require("./helpers");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const tick = (w, ms) => new Promise((r) => w.setTimeout(r, ms || 25));
const EXT_ID = "abcdefghijklmnopabcdefghijklmnop";

function page(html, scripts, chromeStub, extra) {
  const dom = new JSDOM(read(html), { url: "chrome-extension://" + EXT_ID + "/" + html.replace(/^extension\//, ""), runScripts: "outside-only" });
  const w = dom.window;
  w.chrome = chromeStub;
  if (extra) extra(w);
  scripts.forEach((f) => w.eval(read(f)));
  return w;
}
const press = (w, id) => w.document.getElementById(id).click();

// --- Profile (options) page --------------------------------------------------
function optionsPage(opts) {
  const o = opts || {};
  const sent = [];
  let synced = { profile: { major: "CS", courses: "bps", language: "English", courseNames: { bps: "Business Process Support" } } };
  const chrome = {
    runtime: {
      sendMessage: async (msg) => {
        sent.push(msg.action);
        if (o.fail && o.fail === msg.action) throw new Error("helper not installed");
        if (msg.action === "mcpPairingCheck") return { approved: !!o.approved };
        if (msg.action === "mcpApprove") return o.approveReply || { ok: true };
        return { ok: true };
      },
    },
    storage: { sync: {
      get: (k, cb) => cb(JSON.parse(JSON.stringify(synced))),
      set: (v, cb) => { synced = JSON.parse(JSON.stringify(v)); if (cb) cb(); },
    } },
  };
  const w = page("extension/options/options.html", ["extension/lib/errors.js", "extension/lib/ai-sites.js", "extension/options/options.js"], chrome);
  return { w, sent, synced: () => synced };
}

test("Profile page: fields load, Save keeps auto-added course names", async () => {
  const p = optionsPage();
  await tick(p.w);
  assert.equal(p.w.document.getElementById("major").value, "CS");
  assert.match(p.w.document.getElementById("auto").textContent, /Business Process Support \(bps\)/);
  p.w.document.getElementById("language").value = "Arabic";
  p.w.document.getElementById("ai").value = "gemini";
  press(p.w, "save");
  await tick(p.w);
  assert.equal(p.synced().profile.language, "Arabic");
  assert.equal(p.synced().profile.ai, "gemini");
  assert.deepEqual(p.synced().profile.courseNames, { bps: "Business Process Support" });
  assert.equal(p.w.document.getElementById("ok").textContent, "Saved");
});

test("Profile page: Enable / Disable MCP bridge report their result", async () => {
  const p = optionsPage({ approveReply: { ok: true, warning: "Install the MCP helper first." } });
  await tick(p.w);
  assert.match(p.w.document.getElementById("status").textContent, /disabled/);
  press(p.w, "mcpEnable");
  await tick(p.w);
  assert.match(p.w.document.getElementById("status").textContent, /enabled \(read-only, local\)\.\nInstall the MCP helper first\./);
  press(p.w, "mcpDisable");
  await tick(p.w);
  assert.match(p.w.document.getElementById("status").textContent, /MCP bridge disabled\./);
  assert.deepEqual(p.sent, ["mcpPairingCheck", "mcpApprove", "mcpRevoke"]);
});

test("Profile page: a failing Enable explains the problem instead of crashing", async () => {
  const p = optionsPage({ fail: "mcpApprove" });
  await tick(p.w);
  press(p.w, "mcpEnable");
  await tick(p.w);
  assert.match(p.w.document.getElementById("status").textContent, /^Could not enable MCP bridge:/);
});

// --- Transcript helper install page -----------------------------------------
function installPage(opts) {
  const o = opts || {};
  const downloads = [];
  const clipboard = [];
  const port = { listeners: {}, posted: [] };
  const chrome = {
    runtime: {
      id: o.id === undefined ? EXT_ID : o.id,
      lastError: null,
      getURL: (p) => "chrome-extension://" + EXT_ID + "/" + p,
      sendMessage: async (msg) => (msg.action === "transcribeAll" ? { ok: true, queued: ["BPS"] } : { ok: true }),
      connectNative: () => ({
        onMessage: { addListener: (fn) => (port.listeners.msg = fn) },
        onDisconnect: { addListener: (fn) => (port.listeners.disc = fn) },
        postMessage: (m) => { port.posted.push(m); if (o.pong) setTimeout(() => port.listeners.msg(o.pong), 0); },
        disconnect: () => {},
      }),
    },
  };
  const w = page("extension/install/index.html", ["extension/install/oneclick.js", "extension/install/install.js"], chrome, (win) => {
    Object.defineProperty(win.navigator, "platform", { value: "Win32", configurable: true });
    Object.defineProperty(win.navigator, "clipboard", { value: { writeText: async (t) => clipboard.push(t) }, configurable: true });
    win.fetch = async (url) => ({ ok: true, status: 200, text: async () => "# " + url.split("/").pop(), blob: async () => new win.Blob(["x"]) });
    win.URL.createObjectURL = () => "blob:stub";
    win.URL.revokeObjectURL = () => {};
    win.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  });
  return { w, downloads, clipboard, port };
}

test("Install page: the three one-click buttons download the right installer", async () => {
  const p = installPage();
  assert.match(p.w.document.getElementById("choiceHint").textContent, /Windows/);
  press(p.w, "win"); await tick(p.w);
  press(p.w, "mac"); await tick(p.w);
  press(p.w, "linux"); await tick(p.w);
  assert.deepEqual(p.downloads, [
    "HTU-Bridge-Transcript-Helper-Installer.cmd",
    "HTU-Bridge-Transcript-Helper-Installer.command",
    "HTU-Bridge-Transcript-Helper-Installer.sh",
  ]);
  assert.match(p.w.document.getElementById("out").textContent, /Installer downloaded/);
});

test("Install page: one-click buttons are off until the extension has a real id", () => {
  const p = installPage({ id: "" });
  ["win", "mac", "linux"].forEach((id) => assert.equal(p.w.document.getElementById(id).disabled, true, id));
});

test("Install page: manual install / uninstall buttons download the scripts", async () => {
  const p = installPage();
  ["manualWin", "manualSh", "unwin", "unsh"].forEach((id) => press(p.w, id));
  await tick(p.w);
  assert.deepEqual(p.downloads.sort(), ["install.ps1", "install.sh", "uninstall.ps1", "uninstall.sh"]);
});

test("Install page: Copy puts the extension id on the clipboard", async () => {
  const p = installPage();
  press(p.w, "copyid");
  await tick(p.w);
  assert.deepEqual(p.clipboard, [EXT_ID]);
  assert.equal(p.w.document.getElementById("copyid").textContent, "Copied!");
});

test("Install page: Check my installation reports a working helper and starts transcripts", async () => {
  const p = installPage({ pong: { ok: true, ytdlp: true, whisper: true, model: "small" } });
  press(p.w, "check");
  await tick(p.w, 50);
  const out = p.w.document.getElementById("out").textContent;
  assert.match(out, /Connected to the transcript helper/);
  assert.match(out, /Transcribing videos now for: BPS/);
  assert.equal(JSON.stringify(p.port.posted), JSON.stringify([{ id: 1, cmd: "ping" }]));
});

test("Install page: Check explains when the helper is missing", async () => {
  const p = installPage();
  press(p.w, "check");
  p.w.chrome.runtime.lastError = { message: "Specified native messaging host not found." };
  p.port.listeners.disc();
  await tick(p.w);
  assert.match(p.w.document.getElementById("out").textContent, /could not start the helper:\nSpecified native messaging host not found/);
});

// --- SIS "Search many courses" panel -----------------------------------------
const SIS_URL = "https://sis.htu.edu.jo/Classes.aspx";
function sisPanel() {
  const { w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]);
  const store = {};
  w.chrome.storage = { local: {
    get: async (k) => (k in store ? { [k]: store[k] } : {}),
    set: async (o) => Object.assign(store, JSON.parse(JSON.stringify(o))),
    remove: async (k) => { delete store[k]; },
  } };
  const clip = [];
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => clip.push(t) }, configurable: true });
  let searched = 0;
  w.document.getElementById("ctl00_ContentPlaceHolder1_btnSearch").addEventListener("click", (e) => { e.preventDefault(); searched++; });
  return { w, store, clip, searched: () => searched, status: () => w.document.getElementById("htu-sis-bstatus").textContent };
}

test("SIS panel: the toggle opens it and shows which term will be searched", () => {
  const p = sisPanel();
  const box = p.w.document.getElementById("htu-sis-batch");
  assert.equal(box.style.display, "none");
  press(p.w, "htu-sis-batch-toggle");
  assert.equal(box.style.display, "");
  assert.match(p.status(), /Will search in: Year 2025 · Semester First/);
  press(p.w, "htu-sis-batch-toggle");
  assert.equal(box.style.display, "none");
});

test("SIS panel: Start with no numbers asks for them; with numbers it types the first and presses Search", async () => {
  const p = sisPanel();
  press(p.w, "htu-sis-bstart");
  await tick(p.w);
  assert.match(p.status(), /Paste at least one course number/);
  p.w.document.getElementById("htu-sis-nums").value = "40201341, 40201320";
  press(p.w, "htu-sis-bstart");
  await tick(p.w, 50);
  assert.equal(p.searched(), 1);
  assert.equal(p.w.document.getElementById("ctl00_ContentPlaceHolder1_txtCRS_No").value, "40201341");
  assert.deepEqual(p.store.sisBatchJob.numbers, ["40201341", "40201320"]);
});

test("SIS panel: pressing the button again while running asks it to stop", async () => {
  const p = sisPanel();
  p.store.sisBatchJob = { numbers: ["40201341"], i: 0, results: [], awaiting: true, stop: false, startedAt: new Date().toISOString() };
  press(p.w, "htu-sis-bstart");
  await tick(p.w);
  assert.equal(p.store.sisBatchJob.stop, true);
  assert.match(p.status(), /Stopping after this course/);
});

test("SIS panel: Copy for AI copies the finished result", async () => {
  const p = sisPanel();
  p.store.sisBatchJob = { numbers: ["40201360"], i: 0, results: [], awaiting: true, stop: false, startedAt: new Date().toISOString() };
  p.w.URL.createObjectURL = () => "blob:stub";
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function () {};
  assert.equal(await p.w.HTUSIS.runBatch(p.w.document, { delayMs: 0 }), "finished");
  const copy = p.w.document.getElementById("htu-sis-bcopy");
  assert.equal(copy.style.display, "");
  copy.click();
  await tick(p.w);
  assert.match(p.clip[0], /## 40201360 — Application Development \(5 sections\)/);
  assert.match(copy.textContent, /Copied!/);
});

test("SIS page: 'Copy course list for AI' copies the visible table", async () => {
  const p = sisPanel();
  press(p.w, "htu-sis-copy");
  await tick(p.w);
  assert.match(p.clip[0], /# SIS course list/);
  assert.match(p.clip[0], /\| 40201360 \| 5 \|/);
});

// --- Welcome guide -----------------------------------------------------------
function welcomePage() {
  let synced = { profile: { major: "CS", language: "English" } };
  const local = {};
  const opened = [];
  const chrome = {
    runtime: { getURL: (p) => "chrome-extension://" + EXT_ID + "/" + p },
    tabs: { create: (o) => opened.push(o.url) },
    storage: {
      sync: { get: (k, cb) => cb(JSON.parse(JSON.stringify(synced))), set: (v, cb) => { synced = JSON.parse(JSON.stringify(v)); if (cb) cb(); } },
      local: { get: (k, cb) => cb({ ...local }), set: (v) => Object.assign(local, v) },
    },
  };
  const w = page("extension/welcome/welcome.html", ["extension/lib/ai-sites.js", "extension/welcome/welcome.js"], chrome);
  return { w, opened, local, synced: () => synced };
}

test("Welcome guide: picking an AI and answer language saves them to the profile", async () => {
  const p = welcomePage();
  assert.equal(p.local.onboarded, true);
  const claude = [...p.w.document.querySelectorAll("#aiChoices button")].find((b) => b.textContent === "Claude");
  claude.click();
  await tick(p.w);
  assert.equal(p.synced().profile.ai, "claude");
  assert.equal(p.synced().profile.major, "CS"); // other fields kept
  assert.equal(claude.getAttribute("aria-pressed"), "true");
  p.w.document.querySelector('#langChoices [data-lang="Arabic"]').click();
  await tick(p.w);
  assert.equal(p.synced().profile.language, "Arabic");
  assert.match(p.w.document.getElementById("saved").textContent, /Saved/);
});

test("Welcome guide: Arabic switch flips the page to right-to-left Arabic, and back", () => {
  const p = welcomePage();
  press(p.w, "langAr");
  assert.equal(p.w.document.documentElement.dir, "rtl");
  assert.match(p.w.document.querySelector('[data-t="title"]').textContent, /أهلاً/);
  press(p.w, "langEn");
  assert.equal(p.w.document.documentElement.dir, "ltr");
  assert.equal(p.w.document.querySelector('[data-t="title"]').textContent, "Welcome to HTU Bridge");
});

test("Welcome guide: buttons open eLearning and the transcript setup", () => {
  const p = welcomePage();
  press(p.w, "openElearning");
  press(p.w, "finish");
  press(p.w, "openSetup");
  assert.deepEqual(p.opened, ["https://elearning.htu.edu.jo/my/", "https://elearning.htu.edu.jo/my/", "chrome-extension://" + EXT_ID + "/install/index.html"]);
});

