// The setup page (extension/setup): one question per screen, then the settings
// list, the lecture-video installer and the advanced part.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const EXT_ID = "abcdefghijklmnopabcdefghijklmnop";
const GOOD = { ok: true, ytdlp: true, whisper: true, model: "small", ocr: true, version: 11 };
// A helper from before 0.9.33: works, but sends no version.
const OLD = { ok: true, ytdlp: true, whisper: true, model: "small" };
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 25));
const openPages = [];
test.after(() => openPages.forEach((w) => w.close())); // stops the page's timers

async function setupPage(opts) {
  const o = opts || {};
  let synced = { profile: Object.assign({ language: "English" }, o.profile) };
  const local = Object.assign({}, o.local);
  const p = { downloads: [], clipboard: [], opened: [], sent: [], posted: [], listeners: {} };
  const dom = new JSDOM(read("extension/setup/index.html"), { url: "chrome-extension://" + EXT_ID + "/setup/index.html" + (o.hash || ""), runScripts: "outside-only" });
  const w = dom.window;
  openPages.push(w);
  w.chrome = {
    runtime: {
      id: o.id === undefined ? EXT_ID : o.id,
      lastError: null,
      getURL: (u) => "chrome-extension://" + EXT_ID + "/" + u,
      sendMessage: async (msg) => {
        p.sent.push(msg.action);
        if (o.fail === msg.action) throw new Error("helper not installed");
        if (msg.action === "mcpApprove") return o.approveReply || { ok: true };
        return { ok: true };
      },
      connectNative: () => ({
        onMessage: { addListener: (fn) => (p.listeners.msg = fn) },
        onDisconnect: { addListener: (fn) => (p.listeners.disc = fn) },
        postMessage: (m) => { p.posted.push(m); if (o.pong) setTimeout(() => p.listeners.msg(o.pong), 0); },
        disconnect: () => {},
      }),
    },
    permissions: { request: async (q) => { p.asked = q; return o.allow !== false; } },
    tabs: { create: (t) => p.opened.push(t.url) },
    storage: {
      sync: { get: (k, cb) => cb(JSON.parse(JSON.stringify(synced))), set: (v, cb) => { synced = JSON.parse(JSON.stringify(v)); if (cb) cb(); } },
      local: { get: (k, cb) => { const r = { ...local }; if (cb) cb(r); return Promise.resolve(r); }, set: (v) => Object.assign(local, v) },
    },
  };
  Object.defineProperty(w.navigator, "platform", { value: "Win32", configurable: true });
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => p.clipboard.push(t) }, configurable: true });
  w.fetch = async (url) => ({ ok: !o.noFiles, status: o.noFiles ? 404 : 200, text: async () => "# " + url.split("/").pop() });
  w.URL.createObjectURL = () => "blob:stub";
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { p.downloads.push(this.download); };
  ["lib/errors.js", "lib/ai-sites.js", "lib/site.js", "install/oneclick.js", "setup/strings.js", "setup/helper.js", "setup/setup.js", "setup/advanced.js"]
    .forEach((f) => w.eval(read("extension/" + f)));
  const $ = (id) => w.document.getElementById(id);
  Object.assign(p, {
    w, $, local, profile: () => synced.profile,
    title: () => w.document.querySelector("h1").textContent,
    press: async (id) => { $(id).click(); await tick(); },
    pick: async (value) => { w.document.querySelector('[data-value="' + value + '"]').click(); await tick(); },
    answer: async (text) => { // type and press Enter
      $("answer").value = text;
      $("answer").dispatchEvent(new w.Event("input", { bubbles: true }));
      $("answer").form.requestSubmit();
      await tick();
    },
    helperMissing: async (why) => { p.listeners.disc({ error: { message: why || "No such native application" } }); await tick(); },
  });
  await tick();
  return p;
}

test("Setup: one question per screen, each answer saves and moves on", async () => {
  const p = await setupPage();
  await p.helperMissing();
  const one = () => assert.equal(p.w.document.querySelectorAll("h1").length, 1);
  assert.equal(p.title(), "What's your name?"); one();
  assert.equal(p.w.document.activeElement.id, "answer"); // ready to type
  assert.equal(p.$("back"), null);
  await p.answer("Lina");
  assert.equal(p.title(), "What do you study, Lina?"); one();
  await p.answer("Cyber Security");
  assert.equal(p.title(), "Where is your eLearning?");
  await p.answer(""); // HTU stays the default
  assert.equal(p.title(), "Which AI do you use?");
  await p.pick("claude");
  await p.pick("gemini");
  await p.press("next");
  assert.equal(p.title(), "Which language should it answer in?");
  await p.pick("Arabic");
  assert.equal(p.title(), "Install the video reader");
  assert.equal(p.w.document.activeElement.id, "install"); // Enter installs
  assert.equal(p.local.onboarded, undefined);
  await p.press("next"); // later
  assert.equal(p.title(), "You're ready, Lina!");
  assert.match(p.$("screen").textContent, /paste it into Claude, Gemini/);
  assert.equal(p.local.onboarded, true);
  assert.deepEqual(p.profile(), { language: "Arabic", name: "Lina", major: "Cyber Security", ais: ["claude", "gemini"], ai: "claude" });
  await p.press("openElearning");
  assert.deepEqual(p.opened, ["https://elearning.htu.edu.jo/my/"]);
});

test("Setup: no name is fine, and Back returns to the question", async () => {
  const p = await setupPage();
  assert.equal(p.$("next").textContent, "Skip");
  await p.answer("");
  assert.equal(p.title(), "What do you study?");
  await p.press("back");
  assert.equal(p.title(), "What's your name?");
});

test("Setup: moves on by itself after typing stops, but not in the middle of a name", async () => {
  const p = await setupPage();
  const type = (text) => { p.$("answer").value = text; p.$("answer").dispatchEvent(new p.w.Event("input", { bubbles: true })); };
  type("Lina ");
  await tick(2000);
  assert.equal(p.title(), "What's your name?"); // a space: another word is coming
  type("Lina Haddad");
  await tick(1000);
  assert.equal(p.title(), "What's your name?");
  await tick(1000);
  assert.equal(p.title(), "What do you study, Lina Haddad?");
  assert.equal(p.profile().name, "Lina Haddad");
  await p.press("back"); // going back must not jump forward again
  await tick(2000);
  assert.equal(p.title(), "What's your name?");
});

test("Setup: the Install button comes first, right under the title", async () => {
  const p = await setupPage({ hash: "#install" });
  await p.helperMissing();
  assert.equal(p.w.document.querySelector("h1").nextElementSibling.id, "install");
});

test("Setup: install downloads once, then the page notices by itself that it works", async () => {
  const p = await setupPage({ hash: "#install" });
  await p.helperMissing();
  assert.deepEqual(p.downloads, []); // never by itself
  await p.press("install");
  assert.deepEqual(p.downloads, ["CourseLens-Transcript-Helper-Installer.cmd"]);
  assert.equal(p.title(), "Now open the file you downloaded");
  p.listeners.msg(GOOD); // the watcher's own ping is answered
  await tick();
  assert.match(p.title(), /It works!/);
  assert.equal(p.w.document.activeElement.id, "next"); // Enter continues
  assert.equal(p.sent.filter((a) => a === "transcribeAll").length, 1);
  await tick(2000); // moves on by itself
  assert.equal(p.title(), "You're ready!");
});

test("Setup: Check now says it is not ready yet, and continuing without waiting works", async () => {
  const p = await setupPage({ hash: "#install" });
  await p.helperMissing();
  await p.press("install");
  await p.press("checkNow");
  await p.helperMissing();
  assert.match(p.$("screen").textContent, /Not ready yet/);
  await p.press("next");
  assert.equal(p.title(), "You're ready!");
});

test("Setup: an installer that cannot be built says so and can be retried", async () => {
  const p = await setupPage({ hash: "#install", noFiles: true });
  await p.helperMissing();
  await p.press("install");
  assert.match(p.$("screen").textContent, /could not be prepared/);
  assert.equal(p.$("install").disabled, false);
});

test("Setup: already installed shows It works, with no download", async () => {
  const p = await setupPage({ hash: "#install", pong: GOOD });
  assert.match(p.title(), /It works!/);
  assert.deepEqual(p.downloads, []);
});

test("Setup: an older helper gets Update now, the same one-click installer, then It works", async () => {
  const opts = { hash: "#install", pong: OLD };
  const p = await setupPage(opts);
  assert.equal(p.title(), "Update your video reader");
  assert.equal(p.$("install").textContent, "Update now");
  assert.match(p.$("screen").textContent, /captured courses stay/);
  assert.equal(p.local.helperOutdated, true);
  assert.deepEqual(p.sent.filter((a) => a === "transcribeAll"), []); // nothing to do with an old helper
  await p.press("install");
  assert.deepEqual(p.downloads, ["CourseLens-Transcript-Helper-Installer.cmd"]);
  assert.equal(p.title(), "Now open the file you downloaded");
  opts.pong = GOOD; // the installer has replaced the helper
  await p.press("checkNow");
  await tick();
  assert.match(p.title(), /It works!/);
  assert.equal(p.local.helperOutdated, false);
  assert.equal(p.sent.filter((a) => a === "transcribeAll").length, 1); // fills old courses in
});

test("Settings: an older helper shows Update needed and the big update button", async () => {
  const p = await setupPage({ local: { onboarded: true }, pong: OLD });
  assert.equal(p.$("goInstall").textContent, "Update your video reader");
  assert.match(p.$("screen").textContent, /Update needed/);
});

test("Setup: install is off until the extension has a real id", async () => {
  const p = await setupPage({ id: "", hash: "#install" });
  assert.equal(p.$("install").disabled, true);
  ["win", "mac", "linux"].forEach((id) => assert.equal(p.$(id).disabled, true, id));
});

test("Setup: Arabic switch flips the page right-to-left, and back", async () => {
  const p = await setupPage();
  await p.press("uiLang");
  assert.equal(p.w.document.documentElement.dir, "rtl");
  assert.match(p.title(), /شو اسمك/);
  await p.press("uiLang");
  assert.equal(p.w.document.documentElement.dir, "ltr");
});

test("Setup: both languages have the same words", async () => {
  const p = await setupPage();
  const s = p.w.HTSetupStrings;
  assert.deepEqual(Object.keys(s.ar).sort(), Object.keys(s.en).sort());
});

test("Settings: a returning student sees the list; changing one line comes straight back", async () => {
  const p = await setupPage({ local: { onboarded: true }, profile: { name: "Omar", ai: "claude", courseNames: { bps: "Business Process Support" } } });
  await p.helperMissing();
  assert.equal(p.title(), "Hi, Omar");
  assert.equal(p.w.document.querySelector("h1").nextElementSibling.id, "goInstall"); // big install first
  assert.match(p.$("auto").textContent, /Business Process Support \(bps\)/);
  await p.press("edit-ai");
  assert.equal(p.title(), "Which AI do you use?");
  await p.pick("gemini");
  await p.press("next"); // Save
  assert.equal(p.title(), "Hi, Omar");
  assert.match(p.$("screen").textContent, /Claude, Gemini/);
  assert.deepEqual(p.profile().courseNames, { bps: "Business Process Support" }); // never lost
});

test("Settings: installed students get no install button", async () => {
  const p = await setupPage({ local: { onboarded: true }, pong: GOOD });
  assert.equal(p.$("goInstall"), null);
  assert.match(p.$("screen").textContent, /Installed/);
});

test("Advanced: every installer and script downloads", async () => {
  const p = await setupPage({ local: { onboarded: true } });
  for (const id of ["win", "mac", "linux", "manualWin", "manualSh", "unwin", "unsh"]) await p.press(id);
  assert.deepEqual(p.downloads, ["CourseLens-Transcript-Helper-Installer.cmd", "CourseLens-Transcript-Helper-Installer.command",
    "CourseLens-Transcript-Helper-Installer.sh", "install.ps1", "install.sh", "uninstall.ps1", "uninstall.sh"]);
  await p.press("copyid");
  assert.deepEqual(p.clipboard, [EXT_ID]);
});

test("Advanced: Check shows the browser's own reason, in Firefox and Chrome", async () => {
  const fx = await setupPage({ id: "htu-bridge@htu-bridge", local: { onboarded: true } });
  fx.$("check").click();
  await fx.helperMissing("No such native application com.htu.bridge.transcriber");
  assert.match(fx.$("out").textContent, /Firefox could not start the helper:\nNo such native application/);
  const cr = await setupPage({ local: { onboarded: true } });
  cr.$("check").click();
  cr.w.chrome.runtime.lastError = { message: "Specified native messaging host not found." };
  cr.listeners.disc();
  await tick();
  assert.match(cr.$("out").textContent, /could not start the helper:\nSpecified native messaging host not found/);
});

test("Advanced: course codes save without dropping the rest of the profile", async () => {
  const p = await setupPage({ local: { onboarded: true }, profile: { name: "Omar" } });
  p.$("courses").value = "bps";
  await p.press("saveCourses");
  assert.equal(p.profile().courses, "bps");
  assert.equal(p.profile().name, "Omar");
});

test("Advanced: MCP bridge on, off, and a failure that explains itself", async () => {
  const p = await setupPage({ local: { onboarded: true }, approveReply: { ok: true, warning: "Install the MCP helper first." } });
  assert.match(p.$("status").textContent, /disabled/);
  await p.press("mcpEnable");
  assert.match(p.$("status").textContent, /enabled \(read-only, local\)\.\nInstall the MCP helper first\./);
  await p.press("mcpDisable");
  assert.match(p.$("status").textContent, /MCP bridge disabled\./);
  const bad = await setupPage({ local: { onboarded: true }, fail: "mcpApprove" });
  await bad.press("mcpEnable");
  assert.match(bad.$("status").textContent, /^Could not enable MCP bridge:/);
});

test("Setup: the student's own eLearning is saved, asked once, and the final button opens it", async () => {
  const p = await setupPage({ hash: "#site" });
  await p.answer("not a site");
  assert.match(p.$("screen").textContent, /does not look like a web address/);
  await p.answer("elearning.zu.edu.jo/my/");
  assert.deepEqual(JSON.parse(JSON.stringify(p.asked)), { origins: ["https://elearning.zu.edu.jo/*"] });
  assert.deepEqual(JSON.parse(JSON.stringify(p.local.sites)), [{ origin: "https://elearning.zu.edu.jo", name: "zu.edu.jo" }]);
  assert.ok(p.sent.includes("sitesSync"));
});

test("Setup: the final button opens the eLearning the student added", async () => {
  const p = await setupPage({ hash: "#done", local: { sites: [{ origin: "https://elearning.zu.edu.jo", name: "zu.edu.jo" }] } });
  await p.press("openElearning");
  assert.deepEqual(p.opened, ["https://elearning.zu.edu.jo/my/"]);
});

test("Setup: a refused site is not saved", async () => {
  const p = await setupPage({ hash: "#site", allow: false });
  await p.answer("elearning.zu.edu.jo");
  assert.equal(p.local.sites, undefined);
  assert.match(p.$("screen").textContent, /Not allowed/);
});

test("the install screen's safety note shows every file the installer runs", async () => {
  const p = await setupPage({ hash: "#install" });
  await p.helperMissing();
  const note = p.w.document.querySelector(".trust details");
  note.open = true;
  note.dispatchEvent(new p.w.Event("toggle"));
  await tick();
  const names = ["install.ps1", "host.cmd", "host.py", "selftest.py", "uninstall.ps1"];
  assert.deepEqual([...note.querySelectorAll("h3")].map((e) => e.textContent), names);
  assert.deepEqual([...note.querySelectorAll("pre")].map((e) => e.textContent), names.map((n) => "# " + n));
});

test("the update screen and the popup say why the video reader needs updating", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  require("../extension/setup/strings.js");
  const { en, ar } = globalThis.HTSetupStrings;
  assert.match(en.updP, /why/);
  assert.match(en.updP, /captions/);
  assert.match(ar.updP, /ليش/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "extension", "popup", "popup.html"), "utf8"), /id="helperUpd">[^<]*failed videos say why/);
});
