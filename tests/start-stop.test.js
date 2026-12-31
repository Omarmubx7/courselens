// Nothing is read until the student presses the button on the page card.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, CFG } = require("./helpers");

const BASE = "https://elearning.htu.edu.jo";
const HOME = BASE + "/course/view.php?id=8356";
const FILES = ["extension/lib/progress.js", "extension/lib/pagebar.js", "extension/lib/auto-rule.js", "extension/content/crawl.js"];
const tick = () => new Promise((r) => setTimeout(r, 30));

function page(status) {
  const { w } = load(HOME, "course_home.html", FILES);
  const sent = [];
  w.chrome.runtime.sendMessage = async (m) => { sent.push(m); return m.action === "crawlGet" ? status : {}; };
  w.chrome.storage = { local: { get: async () => ({}) }, sync: { get: async () => ({}), set: async () => {} } };
  w.CourseLens.loadConfig = async () => CFG;
  const card = () => w.document.getElementById("courselens-progress");
  const go = () => card() && card().querySelector(".go");
  return { w, sent, card, go };
}
const reads = (sent) => sent.filter((m) => m.action === "crawlReset");

test("opening a course only offers Start: nothing is read before the press", async () => {
  const p = page(null);
  await p.w.CourseLens.autoStart();
  await tick();
  assert.equal(p.go().textContent, "Start");
  assert.equal(reads(p.sent).length, 0);
  p.go().click();
  await tick();
  assert.equal(reads(p.sent).length, 1);
});

test("a course the student stopped offers Continue and keeps the saved pages", async () => {
  const p = page({ status: "cancelled", pages: [{ source_url: BASE + "/mod/page/view.php?id=1" }], updatedAt: new Date().toISOString() });
  await p.w.CourseLens.autoStart();
  await tick();
  assert.equal(p.go().textContent, "Continue");
  assert.equal(reads(p.sent).length, 0);
  p.go().click();
  await tick();
  assert.equal(reads(p.sent)[0].resume, true);
});

test("the offer can be closed", async () => {
  const p = page(null);
  await p.w.CourseLens.autoStart();
  p.card().querySelector(".x").click();
  assert.equal(p.card(), null);
});

test("while the videos are read the card has Stop, which stops them", async () => {
  const p = page({ status: "transcribing", pages: [{}], tr: { done: 0, total: 2 }, updatedAt: new Date().toISOString() });
  await p.w.CourseLens.autoStart();
  await tick();
  assert.equal(p.go().textContent, "Stop");
  p.go().click();
  await tick();
  assert.ok(p.sent.some((m) => m.action === "transcribeCancel"));
  assert.equal(p.go().textContent, "Continue");
});

test("Stop while the pages are read ends the reading and offers Continue", async () => {
  const p = page(null);
  const { read } = require("./helpers");
  const fetched = [];
  let release = null;
  const answer = (url, body) => ({ ok: true, url, status: 200, headers: { get: () => "text/html" }, text: async () => body, json: async () => body });
  p.w.fetch = async (url) => {
    url = String(url);
    fetched.push(url);
    if (url.includes("service.php")) {
      return answer(url, [{ data: { cm: [
        { name: "One", url: BASE + "/mod/page/view.php?id=1", module: "page" },
        { name: "Two", url: BASE + "/mod/page/view.php?id=2", module: "page" },
      ] } }]);
    }
    if (url === HOME) return answer(url, read("samples/course_home.html"));
    await new Promise((r) => { release = r; });
    return answer(url, "<div id=region-main><p>text</p></div>");
  };
  await p.w.CourseLens.autoStart();
  p.go().click();
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(fn()); };
  await until(() => release);
  assert.equal(p.go().textContent, "Stop");
  p.go().click();
  assert.equal(p.go().textContent, "Stopping\u2026");
  release();
  await until(() => p.sent.some((m) => m.action === "crawlCancel"));
  await tick();
  assert.ok(!fetched.some((u) => u.endsWith("id=2")), "nothing else is fetched after Stop");
  assert.equal(p.go().textContent, "Continue");
});
