const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

// Runs background/sw.js against an in-memory chrome.storage.local.
// `opts.onNative(msg, reply)` fakes the native transcript helper: reply()
// delivers a host message, and returning nothing means "never answers".
function harness(opts) {
  const o = opts || {};
  const store = {};
  const listeners = [];
  const nativeName = [];
  const badgeCalls = [];
  const chrome = {
    action: {
      setBadgeText: async (details) => { badgeCalls.push(Object.assign({ method: "text" }, details)); },
      setBadgeBackgroundColor: async (details) => { badgeCalls.push(Object.assign({ method: "color" }, details)); },
      setTitle: async (details) => { badgeCalls.push(Object.assign({ method: "title" }, details)); },
    },
    runtime: {
      getURL: (p) => p,
      onMessage: { addListener: (fn) => listeners.push(fn) },
      onInstalled: { addListener: () => {} },
      lastError: null,
      connectNative: (name) => {
        nativeName.push(name);
        const onMsg = [];
        const onDisc = [];
        const port = {
          postMessage: (msg) => {
            if (o.onNative) {
              o.onNative(msg, (reply) => onMsg.forEach((fn) => fn(reply)), () => onDisc.forEach((fn) => fn()));
            }
          },
          onMessage: { addListener: (fn) => onMsg.push(fn) },
          onDisconnect: { addListener: (fn) => onDisc.push(fn) },
          disconnect: () => onDisc.forEach((fn) => fn()),
        };
        return port;
      },
    },
    storage: {
      local: {
        get: async (keys) => {
          if (keys == null) return Object.assign({}, store);
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          list.forEach((k) => { if (k in store) out[k] = store[k]; });
          return out;
        },
        set: async (obj) => { Object.assign(store, obj); },
        remove: async (key) => {
          (Array.isArray(key) ? key : [key]).forEach((k) => { delete store[k]; });
        },
      },
      sync: {
        get: async () => ({}),
        set: async () => {},
      },
    },
  };
  const sandbox = {
    chrome, Promise, Date, console, String, Object, Array, JSON, Math,
    HT_AUTO_UPDATE_DISABLED: true,
    fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }),
  };
  const context = vm.createContext(sandbox);
  // sw.js pulls in the bundle helpers the same way Chrome does.
  sandbox.importScripts = (...rels) => {
    rels.forEach((rel) => {
      // Paths are relative to background/sw.js, so resolve from extension/background/
      const code = fs.readFileSync(path.resolve(path.join(__dirname, "..", "extension", "background"), rel), "utf8");
      vm.runInContext(code, context);
    });
  };
  const src = fs.readFileSync(path.join(__dirname, "..", "extension", "background", "sw.js"), "utf8");
  vm.runInContext(src, context);
  assert.equal(listeners.length, 1);
  const send = (msg) => new Promise((resolve) => listeners[0](msg, {}, resolve));
  return { send, store, nativeName, badgeCalls };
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

test("extension badge mirrors crawl progress and clears when done", async () => {
  const h = harness();
  await h.send({ action: "crawlReset", courseId: "badge" });
  await h.send({ action: "crawlProgress", courseId: "badge", done: 1, total: 4, current: "One" });
  assert.ok(h.badgeCalls.some((call) => call.method === "text" && call.text === "25%"));
  assert.ok(h.badgeCalls.some((call) => call.method === "title" && /1\/4 — One/.test(call.title)));

  await h.send({ action: "crawlDone", courseId: "badge" });
  const lastText = h.badgeCalls.filter((call) => call.method === "text").at(-1);
  assert.equal(lastText.text, "");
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, ms) {
  const limit = Date.now() + (ms || 2000);
  while (Date.now() < limit) {
    if (check()) return true;
    await sleep(5);
  }
  throw new Error("condition not reached");
}

const videoPage = (url) => ({
  source_url: "https://e/lecture",
  title: "Key Concepts",
  type: "lecture",
  markdown: "Intro.",
  videos: [{ tag: "iframe", url: url || "https://player.vimeo.com/video/1098115072?h=30930f4e7c" }],
  attachments: [],
  deadlines: [],
});

test("finished crawl asks the local host for transcripts and bundles the text", async () => {
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd !== "transcript") return;
      assert.equal(msg.video.id, "1098115072");
      assert.equal(msg.video.hash, "30930f4e7c");
      reply({ type: "stage", id: msg.id, stage: "transcribe" });
      reply({ id: msg.id, ok: true, text: "Today we cover switches and addressing.", source: "whisper:small" });
    },
  });
  await h.send({ action: "crawlReset", courseId: "7" });
  await h.send({ action: "crawlPage", courseId: "7", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "7" });

  await until(() => h.store["bundle:7"] && h.store["tx:1098115072"]);
  const crawl = await h.send({ action: "crawlGet", courseId: "7" });
  assert.equal(crawl.status, "done");
  assert.equal(crawl.transcriptCount, 1);
  assert.equal(h.nativeName[0], "com.htu.bridge.transcriber");

  const md = h.store["bundle:7"].markdown;
  assert.match(md, /^transcripts: 1$/m);
  assert.match(md, /#### Transcript \(whisper:small\)/);
  assert.match(md, /Today we cover switches and addressing\./);
});

test("cached transcripts skip the native host entirely", async () => {
  const h = harness();
  h.store["tx:1098115072"] = { id: "1098115072", text: "Cached lecture text.", source: "vimeo-captions" };
  await h.send({ action: "crawlReset", courseId: "8" });
  await h.send({ action: "crawlPage", courseId: "8", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "8" });

  await until(() => h.store["bundle:8"]);
  assert.equal(h.nativeName.length, 0);
  assert.match(h.store["bundle:8"].markdown, /Cached lecture text\./);
});

test("a missing helper is reported but the course bundle is still built", async () => {
  const h = harness({
    onNative: (msg, reply) => {
      reply({ id: msg.id, ok: false, error: "Specified native messaging host not found." });
    },
  });
  await h.send({ action: "crawlReset", courseId: "9" });
  await h.send({ action: "crawlPage", courseId: "9", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "9" });

  await until(() => {
    const c = h.store["crawl:9"];
    return c && c.status === "done" && c.transcribeError && h.store["bundle:9"];
  });
  const crawl = await h.send({ action: "crawlGet", courseId: "9" });
  assert.match(crawl.transcribeError, /native messaging host not found/);
  assert.doesNotMatch(h.store["bundle:9"].markdown, /#### Transcript/);
  assert.match(h.store["bundle:9"].markdown, /Key Concepts/);
});

test("after installing the helper, transcribeStart fills transcripts without a re-crawl", async () => {
  let installed = false;
  const h = harness({
    onNative: (msg, reply) => {
      if (!installed) return reply({ id: msg.id, ok: false, error: "Specified native messaging host not found." });
      reply({ id: msg.id, ok: true, text: "Now it works.", source: "vimeo-captions" });
    },
  });
  await h.send({ action: "crawlReset", courseId: "20" });
  await h.send({ action: "crawlPage", courseId: "20", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "20" });
  await until(() => h.store["crawl:20"] && h.store["crawl:20"].transcribeError);

  installed = true;
  const r = await h.send({ action: "transcribeStart", courseId: "20" });
  assert.equal(r.ok, true);
  assert.equal(r.missing, 1);
  await until(() => h.store["tx:1098115072"] && /Now it works/.test((h.store["bundle:20"] || {}).markdown || ""));
  assert.equal(h.store["crawl:20"].transcribeError, undefined);
  assert.equal(h.store["crawl:20"].pages.length, 1, "pages kept, nothing re-crawled");
});

test("transcribeAll queues every captured course that still lacks transcripts", async () => {
  const h = harness({ onNative: (msg, reply) => reply({ id: msg.id, ok: true, text: "T" + msg.video.id }) });
  h.store["crawl:30"] = { courseId: "30", courseTitle: "A", status: "done", pages: [videoPage("https://player.vimeo.com/video/111")] };
  h.store["crawl:31"] = { courseId: "31", courseTitle: "B", status: "done", pages: [videoPage("https://player.vimeo.com/video/222")] };
  const r = await h.send({ action: "transcribeAll" });
  assert.deepEqual([...r.queued].sort(), ["A", "B"]);
  await until(() => h.store["tx:111"] && h.store["tx:222"] && h.store["bundle:31"]);
});

test("one failing video is skipped and the rest are still transcribed", async () => {
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.video.id === "111") return reply({ id: msg.id, ok: false, error: "could not download audio" });
      reply({ id: msg.id, ok: true, text: "second video text" });
    },
  });
  const pages = [videoPage("https://player.vimeo.com/video/111"), Object.assign(videoPage("https://player.vimeo.com/video/222"), { source_url: "https://e/l2", title: "Two" })];
  await h.send({ action: "crawlReset", courseId: "40" });
  for (const p of pages) await h.send({ action: "crawlPage", courseId: "40", page: p });
  await h.send({ action: "crawlDone", courseId: "40" });
  await until(() => h.store["tx:222"] && h.store["crawl:40"].status === "done" && h.store["crawl:40"].transcribeNote);
  const crawl = h.store["crawl:40"];
  assert.equal(crawl.transcribeError, undefined);
  assert.match(crawl.transcribeNote, /1 video\(s\) could not be transcribed/);
});

test("cancelling the transcript pass keeps captured text and finishes the bundle", async () => {
  let replyRef = null;
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd === "transcript") replyRef = () => reply({ id: msg.id, ok: true, text: "Late text.", source: "whisper:small" });
    },
  });
  await h.send({ action: "crawlReset", courseId: "10" });
  await h.send({ action: "crawlPage", courseId: "10", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "10" });
  await until(() => replyRef);

  const crawl = await h.send({ action: "transcribeCancel", courseId: "10" });
  assert.equal(crawl.status, "done");
  assert.equal(crawl.transcribeNote, "Stopped by you; re-crawl to finish the rest.");
  assert.equal(h.store["bundle:10"].transcripts, 0);
  assert.match(h.store["bundle:10"].markdown, /Key Concepts/);
});

test("two courses finishing crawl while one transcribes — both get transcribed (no silent skip)", async () => {
  let replyA = null;
  let replyB = null;
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd === "transcript" && msg.video.id === "100") {
        replyA = () => reply({ id: msg.id, ok: true, text: "Transcript A", source: "whisper:small" });
      }
      if (msg.cmd === "transcript" && msg.video.id === "200") {
        replyB = () => reply({ id: msg.id, ok: true, text: "Transcript B", source: "whisper:small" });
      }
    },
  });

  const pageA = { source_url: "https://e/a", title: "Course A", type: "lecture", markdown: "x", videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/100" }], attachments: [], deadlines: [] };
  const pageB = { source_url: "https://e/b", title: "Course B", type: "lecture", markdown: "x", videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/200" }], attachments: [], deadlines: [] };

  await h.send({ action: "crawlReset", courseId: "A" });
  await h.send({ action: "crawlPage", courseId: "A", page: pageA });
  await h.send({ action: "crawlDone", courseId: "A" });

  await until(() => replyA, 2000);

  await h.send({ action: "crawlReset", courseId: "B" });
  await h.send({ action: "crawlPage", courseId: "B", page: pageB });
  await h.send({ action: "crawlDone", courseId: "B" });

  replyA({ id: 1, ok: true, text: "Transcript A", source: "whisper:small" });

  await until(() => replyB, 2000);

  replyB({ id: 2, ok: true, text: "Transcript B", source: "whisper:small" });

  await until(() => {
    const b = h.store["bundle:B"];
    return b && b.markdown && b.markdown.includes("Transcript B");
  }, 2000);
  assert.match(h.store["bundle:A"].markdown, /Transcript A/);
  assert.match(h.store["bundle:B"].markdown, /Transcript B/);
});
