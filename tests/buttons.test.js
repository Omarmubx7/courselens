// Click tests for the SIS "Search many courses" panel (the setup page: setup.test.js).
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
