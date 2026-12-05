const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Runs background/sw.js against an in-memory chrome.storage.local.
function harness() {
  const store = {};
  const listeners = [];
  const chrome = {
    runtime: {
      onMessage: { addListener: (fn) => listeners.push(fn) },
      onInstalled: { addListener: () => {} },
    },
    storage: {
      local: {
        get: async (key) => (key in store ? { [key]: store[key] } : {}),
        set: async (obj) => { Object.assign(store, obj); },
        remove: async (key) => { delete store[key]; },
      },
      sync: { get: (_k, cb) => cb && cb({}), set: () => {} },
    },
  };
  const src = fs.readFileSync(path.join(__dirname, "..", "extension", "background", "sw.js"), "utf8");
  vm.runInNewContext(src, { chrome, Promise, Date, console, String, Object, Array });
  assert.equal(listeners.length, 1);
  const send = (msg) => new Promise((resolve) => listeners[0](msg, {}, resolve));
  return { send, store };
}

const page = (url, title, type) => ({ source_url: url, title, type: type || "lecture", markdown: "x", videos: [], attachments: [], deadlines: [] });

test("crawl state is persisted per course and survives resets", async () => {
  const h = harness();
  await h.send({ action: "crawlReset", courseId: "8356" });
  await h.send({ action: "crawlPage", courseId: "8356", page: page("https://e/1", "One") });
  await h.send({ action: "crawlPage", courseId: "8356", page: page("https://e/2", "Two") });
  await h.send({ action: "crawlProgress", courseId: "8356", done: 2, total: 5, current: "Two" });

  let crawl = await h.send({ action: "crawlGet", courseId: "8356" });
  assert.equal(crawl.status, "running");
  assert.equal(crawl.pages.length, 2);
  assert.equal(crawl.done, 2);
  assert.equal(crawl.total, 5);

  await h.send({ action: "crawlDone", courseId: "8356" });
  crawl = await h.send({ action: "crawlGet", courseId: "8356" });
  assert.equal(crawl.status, "done");

  // Resume keeps stored pages, a fresh crawl does not.
  await h.send({ action: "crawlReset", courseId: "8356", resume: true });
  assert.equal((await h.send({ action: "crawlGet", courseId: "8356" })).pages.length, 2);
  await h.send({ action: "crawlReset", courseId: "8356", resume: false });
  assert.equal((await h.send({ action: "crawlGet", courseId: "8356" })).pages.length, 0);
});

test("duplicate pages are ignored, course home sets the title", async () => {
  const h = harness();
  await h.send({ action: "crawlReset", courseId: "9" });
  await h.send({ action: "crawlPage", courseId: "9", page: page("https://e/home", "Networking", "course_home") });
  await h.send({ action: "crawlPage", courseId: "9", page: page("https://e/home", "Networking", "course_home") });
  const crawl = await h.send({ action: "crawlGet", courseId: "9" });
  assert.equal(crawl.pages.length, 1);
  assert.equal(crawl.courseTitle, "Networking");
});

test("cancel and error states are recorded", async () => {
  const h = harness();
  await h.send({ action: "crawlReset", courseId: "1" });
  await h.send({ action: "crawlCancel", courseId: "1" });
  assert.equal((await h.send({ action: "crawlGet", courseId: "1" })).status, "cancelled");

  await h.send({ action: "crawlReset", courseId: "2" });
  await h.send({ action: "crawlError", courseId: "2", error: "session expired" });
  const crawl = await h.send({ action: "crawlGet", courseId: "2" });
  assert.equal(crawl.status, "error");
  assert.equal(crawl.error, "session expired");
});

test("crawlClear deletes the course and unknown actions are rejected", async () => {
  const h = harness();
  await h.send({ action: "crawlReset", courseId: "3" });
  await h.send({ action: "crawlClear", courseId: "3" });
  assert.equal(await h.send({ action: "crawlGet", courseId: "3" }), null);
  assert.match((await h.send({ action: "crawlNope", courseId: "3" })).error, /unknown action/);
});

test("messages are serialized so parallel page writes cannot interleave", async () => {
  const h = harness();
  await h.send({ action: "crawlReset", courseId: "5" });
  const msgs = [];
  for (let i = 0; i < 20; i++) msgs.push({ action: "crawlPage", courseId: "5", page: page("https://e/" + i, "P" + i) });
  // Fire without awaiting, as the content script does.
  msgs.forEach((m) => h.send(m));
  await h.send({ action: "crawlProgress", courseId: "5", done: 20, total: 20 });
  const crawl = await h.send({ action: "crawlGet", courseId: "5" });
  assert.equal(crawl.pages.length, 20);
});
