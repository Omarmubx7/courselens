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
  const installed = [];
  const startup = [];
  const chrome = {
    action: {
      setBadgeText: async (details) => { badgeCalls.push(Object.assign({ method: "text" }, details)); },
      setBadgeBackgroundColor: async (details) => { badgeCalls.push(Object.assign({ method: "color" }, details)); },
      setTitle: async (details) => { badgeCalls.push(Object.assign({ method: "title" }, details)); },
    },
    runtime: {
      getURL: (p) => p,
      onMessage: { addListener: (fn) => listeners.push(fn) },
      onInstalled: { addListener: (fn) => installed.push(fn) },
      onStartup: { addListener: (fn) => startup.push(fn) },
      onUpdateAvailable: { addListener: (fn) => (chrome.updateAvailable = fn) },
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
  if (o.extra) Object.assign(chrome, o.extra);
  const sandbox = {
    chrome, Promise, Date, console, String, Object, Array, JSON, Math, URL, clearTimeout, btoa,
    // The worker's long helper deadline must not keep the test process alive.
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); if (ms >= 60000) t.unref(); return t; },
    HT_AUTO_UPDATE_DISABLED: true,
    ...o.sandbox,
    fetch: o.fetch || (async () => ({ ok: false, status: 503, json: async () => ({}) })),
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
  return { context, chrome, send, store, nativeName, badgeCalls, startup, fireInstalled: (details) => installed.forEach((fn) => fn(details)) };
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

  await until(() => h.store["tx:1098115072"] && h.store["crawl:7"].status === "done");
  const crawl = await h.send({ action: "crawlGet", courseId: "7" });
  assert.equal(crawl.status, "done");
  assert.equal(crawl.transcriptCount, 1);
  assert.equal(h.nativeName[0], "com.htu.bridge.transcriber");

  const md = h.store["bundle:7"].markdown;
  assert.match(md, /^transcripts: 1$/m);
  assert.match(md, /#### Transcript \(whisper:small\)/);
  assert.match(md, /Today we cover switches and addressing\./);
});

test("an mp4 uploaded to eLearning is downloaded by the background and streamed to the helper", async () => {
  const MP4 = "https://elearning.htu.edu.jo/pluginfile.php/260451/mod_label/intro/Onion%20Model.mp4";
  const bytes = new Uint8Array(700 * 1024).map((_, i) => i % 251);
  const fetched = [];
  const got = [];
  let uploaded = false;
  const h = harness({
    fetch: async (url, init) => {
      if (!/^https:/.test(url)) return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
      fetched.push({ url, init });
      let sent = false;
      return {
        ok: true, status: 200,
        headers: { get: (k) => (k === "content-type" ? "video/mp4" : String(bytes.length)) },
        body: { getReader: () => ({ read: async () => (sent ? { done: true } : (sent = true, { done: false, value: bytes })), cancel: () => {} }) },
      };
    },
    onNative: (msg, reply) => {
      if (msg.cmd === "transcript") {
        assert.equal(msg.video.file, true);
        if (!uploaded) return reply({ id: msg.id, ok: false, error: "need_upload" });
        return reply({ id: msg.id, ok: true, text: "The research onion has six layers.", source: "whisper:small" });
      }
      if (msg.cmd === "file_chunk") got.push(Buffer.from(msg.data, "base64"));
      if (msg.cmd === "file_end") uploaded = true;
      reply({ id: msg.id, ok: true });
    },
  });
  const p = page("https://elearning.htu.edu.jo/course/view.php?id=7533", "Computing Research Project", "course_home");
  p.videos = [{ tag: "source", url: MP4 }];
  await h.send({ action: "crawlReset", courseId: "75" });
  await h.send({ action: "crawlPage", courseId: "75", page: p });
  await h.send({ action: "crawlDone", courseId: "75" });

  await until(() => h.store["bundle:75"] && h.store["bundle:75"].transcripts === 1);
  assert.equal(fetched[0].url, MP4);
  assert.equal(fetched[0].init.credentials, "include");
  assert.equal(got.length, 2); // 700 KB in 512 KB pieces
  assert.deepEqual(new Uint8Array(Buffer.concat(got)), bytes);
  assert.match(h.store["bundle:75"].markdown, /The research onion has six layers\./);
});

const POLICY_PNG = "https://elearning.htu.edu.jo/pluginfile.php/77/mod_label/intro/AI%20Policy.png";
const pictureHome = () => {
  const p = page("https://elearning.htu.edu.jo/course/view.php?id=76", "App Dev", "course_home");
  p.markdown = "- [AI Policy](" + POLICY_PNG + ") _(image: not readable here; ask the student what it says)_";
  return p;
};
const pngFetch = (fetched) => async (url, init) => {
  if (!/^https:/.test(url)) return { ok: false, status: 404, text: async () => "", json: async () => ({}) };
  fetched.push(url);
  let sent = false;
  return {
    ok: true, status: 200,
    headers: { get: (k) => (k === "content-type" ? "image/png" : "4") },
    body: { getReader: () => ({ read: async () => (sent ? { done: true } : (sent = true, { done: false, value: new Uint8Array([137, 80, 78, 71]) })), cancel: () => {} }) },
  };
};

test("pictures are downloaded, read by the helper's OCR and added to the course file", async () => {
  const fetched = [];
  let uploaded = false;
  const h = harness({
    fetch: pngFetch(fetched),
    onNative: (msg, reply) => {
      if (msg.cmd === "ocr") {
        assert.equal(msg.file.kind, "image");
        if (!uploaded) return reply({ id: msg.id, ok: false, error: "need_upload" });
        return reply({ id: msg.id, ok: true, text: "Declare every AI tool.", source: "ocr:easyocr" });
      }
      if (msg.cmd === "file_end") uploaded = true;
      reply({ id: msg.id, ok: true });
    },
  });
  await h.send({ action: "crawlReset", courseId: "76" });
  await h.send({ action: "crawlPage", courseId: "76", page: pictureHome() });
  await h.send({ action: "crawlDone", courseId: "76" });
  await until(() => h.store["bundle:76"] && /Declare every AI tool/.test(h.store["bundle:76"].markdown));
  assert.deepEqual(fetched, [POLICY_PNG]);
  assert.match(h.store["bundle:76"].markdown, /#### Text read from pictures/);
});

test("a helper without the picture reader: pictures skipped once, videos still transcribed", async () => {
  const asked = [];
  const h = harness({
    fetch: pngFetch([]),
    onNative: (msg, reply) => {
      asked.push(msg.cmd);
      if (msg.cmd === "ocr") return reply({ id: msg.id, ok: false, error: "unknown command ocr" });
      if (msg.cmd === "transcript") return reply({ id: msg.id, ok: true, text: "Lecture words.", source: "whisper:small" });
      reply({ id: msg.id, ok: true });
    },
  });
  const p = pictureHome();
  p.markdown += "\n- [Other](" + POLICY_PNG.replace("AI%20Policy", "Other") + ")";
  const v = videoPage();
  await h.send({ action: "crawlReset", courseId: "77" });
  await h.send({ action: "crawlPage", courseId: "77", page: p });
  await h.send({ action: "crawlPage", courseId: "77", page: v });
  await h.send({ action: "crawlDone", courseId: "77" });
  await until(() => h.store["tx:1098115072"] && h.store["crawl:77"] && h.store["crawl:77"].status === "done" && h.store["crawl:77"].transcribeNote);
  const crawl = await h.send({ action: "crawlGet", courseId: "77" });
  assert.equal(asked.filter((c) => c === "ocr").length, 1); // asked once, then stopped
  assert.equal(crawl.ocrOff, true);
  assert.match(crawl.transcribeNote, /run the helper setup again/);
  assert.equal(crawl.transcribeError, undefined);
});

for (const [name, pong, expectOpen, expectFlag] of [
  ["an older helper (no version) gets the update page", { ok: true, ytdlp: true, whisper: true }, true, true],
  ["a current helper gets nothing", { ok: true, ytdlp: true, whisper: true, version: 11 }, false, false],
  ["a version 8 helper (info without a version) gets the update page", { ok: true, ramGb: 16 }, true, true],
  ["a very old helper (unknown command) gets the update page", { ok: false, error: "unknown command info" }, true, true],
  ["no helper installed gets nothing", null, false, false],
]) {
  test("after an extension update, " + name, async () => {
    const opened = [];
    const h = harness({
      extra: { tabs: { create: (t) => opened.push(t.url) } },
      onNative: (msg, reply, disconnect) => (pong ? reply(Object.assign({ id: msg.id }, pong)) : disconnect()),
    });
    h.fireInstalled({ reason: "update", previousVersion: "0.9.31" });
    await until(() => "helperOutdated" in h.store);
    assert.equal(h.store.helperOutdated, expectFlag);
    assert.deepEqual(opened.filter((u) => /setup/.test(u)), expectOpen ? ["setup/index.html#install"] : []);
  });
}

test("the helper update page opens once, not again with every extension update", async () => {
  const opened = [];
  const h = harness({
    extra: { tabs: { create: (t) => opened.push(t.url) } },
    onNative: (msg, reply) => reply({ id: msg.id, ok: true, version: 1 }),
  });
  h.fireInstalled({ reason: "update", previousVersion: "0.9.31" });
  await until(() => opened.length === 1);
  delete h.store.helperOutdated;
  h.fireInstalled({ reason: "update", previousVersion: "0.9.32" });
  await until(() => "helperOutdated" in h.store);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(opened.filter((u) => /setup/.test(u)), ["setup/index.html#install"]);
});

test("videos the student stopped are not started again after the helper setup", async () => {
  const course = (id, more) => Object.assign({ courseId: id, courseTitle: id, status: "done",
    pages: [videoPage("https://player.vimeo.com/video/90" + id)] }, more);
  const h = harness({ onNative: (msg, reply) => reply({ id: msg.id, ok: true, text: "words" }) });
  h.store["crawl:1"] = course("1", { transcribeNote: "Stopped by you; re-crawl to finish the rest." });
  h.store["crawl:2"] = course("2", { status: "cancelled" });
  h.store["crawl:3"] = course("3");
  const r = await h.send({ action: "transcribeAll" });
  assert.deepEqual(Array.from(r.queued), ["3"]);
});

test("a capture that meets an older helper turns on the popup reminder", async () => {
  const h = harness({
    fetch: pngFetch([]),
    onNative: (msg, reply) => reply(msg.cmd === "ocr" ? { id: msg.id, ok: false, error: "unknown command ocr" } : { id: msg.id, ok: true }),
  });
  await h.send({ action: "crawlReset", courseId: "78" });
  await h.send({ action: "crawlPage", courseId: "78", page: pictureHome() });
  await h.send({ action: "crawlDone", courseId: "78" });
  await until(() => h.store.helperOutdated === true);
});

test("cached transcripts skip the native host entirely", async () => {
  const h = harness();
  h.store["tx:1098115072"] = { id: "1098115072", text: "Cached lecture text.", source: "whisper:small" };
  await h.send({ action: "crawlReset", courseId: "8" });
  await h.send({ action: "crawlPage", courseId: "8", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "8" });

  await until(() => h.store["bundle:8"]);
  assert.equal(h.nativeName.length, 0);
  assert.match(h.store["bundle:8"].markdown, /Cached lecture text\./);
});

test("legacy cached vimeo-captions are ignored so Whisper re-transcribes them", async () => {
  const asked = [];
  const h = harness({
    onNative: (msg, reply) => {
      asked.push(msg.cmd);
      if (msg.cmd === "transcript") return reply({ id: msg.id, ok: true, text: "Fresh Arabic transcript.", source: "whisper:small" });
      reply({ id: msg.id, ok: true });
    },
  });
  h.store["tx:1098115072"] = { id: "1098115072", text: "I know salafiqom phonetic junk.", source: "vimeo-captions" };
  await h.send({ action: "crawlReset", courseId: "79" });
  await h.send({ action: "crawlPage", courseId: "79", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "79" });

  await until(() => h.store["bundle:79"] && /Fresh Arabic transcript\./.test(h.store["bundle:79"].markdown));
  assert.ok(asked.includes("transcript"));
  assert.match(h.store["bundle:79"].markdown, /Fresh Arabic transcript\./);
  assert.doesNotMatch(h.store["bundle:79"].markdown, /salafiqom/);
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
      reply({ id: msg.id, ok: true, text: "Now it works.", source: "whisper:small" });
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

// --- Microsoft Teams: the reader runs only on sites the student allowed ------
function teamsHarness(granted) {
  const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extension", "config.json"), "utf8"));
  const registered = new Map();
  const calls = [];
  const h = harness({
    fetch: async (url) => { calls.push(["fetch", url]); return { ok: true, json: async () => CFG }; },
    extra: {
      permissions: {
        contains: async ({ origins }) => origins.every((x) => granted.includes(x)),
        onAdded: { addListener: () => {} },
        onRemoved: { addListener: () => {} },
      },
      scripting: {
        getRegisteredContentScripts: async () => Array.from(registered.values()),
        registerContentScripts: async (list) => list.forEach((s) => registered.set(s.id, s)),
        unregisterContentScripts: async ({ ids }) => ids.forEach((id) => registered.delete(id)),
      },
    },
  });
  return Object.assign(h, { registered, calls, CFG });
}

test("Teams: no reader is registered until the student allows Teams", async () => {
  const h = teamsHarness([]);
  const r = await h.send({ action: "teamsSync" });
  assert.deepEqual(JSON.parse(JSON.stringify(r)), { "htu-teams": false, "htu-teams-files": false, "htu-teams-video": false });
  assert.equal(h.registered.size, 0);
});

test("Teams: allowed sites get the reader; the SharePoint one runs in frames (Shared tab)", async () => {
  const h = teamsHarness(["https://teams.microsoft.com/*", "https://teams.cloud.microsoft/*", "https://hatuniversity.sharepoint.com/*", "https://hatuniversity-my.sharepoint.com/*"]);
  await h.send({ action: "teamsSync" });
  const main = h.registered.get("htu-teams");
  const files = h.registered.get("htu-teams-files");
  assert.deepEqual(JSON.parse(JSON.stringify(files.js)), ["vendor/pdfjs/pdf.min.js", "lib/pdf.js", "lib/office.js", "lib/filetext.js", "lib/progress.js", "lib/html2md.js", "lib/auto-rule.js", "content/teams.js"]);
  assert.deepEqual(main.matches, h.CFG.teams.hosts);
  assert.deepEqual(JSON.parse(JSON.stringify(main.js)), ["lib/progress.js", "lib/pagebar.js", "lib/html2md.js", "lib/auto-rule.js", "content/teams.js"]);
  assert.equal(main.allFrames, false);
  assert.deepEqual(files.matches, h.CFG.teams.file_hosts);
  assert.equal(files.allFrames, true);
  // A second sync changes nothing.
  await h.send({ action: "teamsSync" });
  assert.equal(h.registered.size, 3);
  // The recording page reader is separate and only knows the recording site.
  const video = h.registered.get("htu-teams-video");
  assert.deepEqual(JSON.parse(JSON.stringify(video.js)), ["content/stream.js"]);
  assert.deepEqual(video.matches, h.CFG.teams.video_hosts);
  assert.equal(video.allFrames, false);
});

test("Teams: taking access away removes the reader", async () => {
  const granted = ["https://teams.microsoft.com/*", "https://teams.cloud.microsoft/*", "https://hatuniversity.sharepoint.com/*", "https://hatuniversity-my.sharepoint.com/*"];
  const h = teamsHarness(granted);
  await h.send({ action: "teamsSync" });
  granted.length = 0;
  await h.send({ action: "teamsSync" });
  assert.equal(h.registered.size, 0);
});

test("Teams content script gets its selectors from the service worker", async () => {
  const h = teamsHarness([]);
  const cfg = await h.send({ action: "configGet" });
  assert.equal(cfg.teams.post, "[data-tid=channel-pane-message]");
});

// --- Meeting recordings: open, ask once, close ---------------------------------
function videoHarness(over) {
  const o = Object.assign({ finalUrl: null, replies: [{ ok: true, lines: ["[0:09] hello"], note: "" }], tabUrl: "https://hatuniversity-my.sharepoint.com/personal/x/_layouts/15/stream.aspx" }, over || {});
  const created = [], removed = [], sent = [];
  const listeners = [];
  const tabs = {
    create: async (d) => { created.push(d); return { id: 7, status: "complete" }; },
    get: async () => ({ id: 7, status: "complete", url: o.finalUrl || o.tabUrl }),
    remove: async (id) => { removed.push(id); },
    sendMessage: async (id, msg) => { sent.push(msg); const r = o.replies.shift(); if (r instanceof Error) throw r; return r; },
    onUpdated: { addListener: (fn) => listeners.push(fn), removeListener: () => {} },
  };
  return { created, removed, sent, tabs };
}
async function withTabs(v, run) {
  // teamsHarness builds its own chrome; give it tabs through the same object the worker sees.
  const h = harnessWithTabs(v.tabs);
  return run(h);
}
function harnessWithTabs(tabs) {
  const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extension", "config.json"), "utf8"));
  const h = harness({ fetch: async () => ({ ok: true, json: async () => CFG }), extra: { tabs } });
  return Object.assign(h, { CFG });
}
const REC = "https://hatuniversity-my.sharepoint.com/:v:/g/personal/x_htu_edu_jo/abc?e=1";

test("recording: the page is opened in the background, asked once, and closed", async () => {
  const v = videoHarness();
  await withTabs(v, async (h) => {
    const r = await h.send({ action: "teamsVideo", url: REC });
    assert.equal(r.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(r.lines)), ["[0:09] hello"]);
    assert.equal(v.created.length, 1);
    assert.equal(v.created[0].active, false, "quiet, not in front");
    assert.deepEqual(v.removed, [7], "the tab is closed again");
    assert.equal(v.sent[0].action, "streamTranscript");
  });
});

test("recording: only the allowed recording site is ever opened", async () => {
  const v = videoHarness();
  await withTabs(v, async (h) => {
    for (const bad of ["https://evil.example/x", "http://hatuniversity-my.sharepoint.com/x", "not a url", "https://hatuniversity-my.sharepoint.com.evil.example/x"]) {
      const r = await h.send({ action: "teamsVideo", url: bad });
      assert.equal(r.ok, false, bad);
    }
    assert.equal(v.created.length, 0, "no tab was opened for any of them");
  });
});

test("recording: a sign-in page is reported, and the tab is still closed", async () => {
  const v = videoHarness({ finalUrl: "https://login.microsoftonline.com/common/oauth2/authorize" });
  await withTabs(v, async (h) => {
    const r = await h.send({ action: "teamsVideo", url: REC });
    assert.equal(r.ok, false);
    assert.match(r.error, /sign in/i);
    assert.deepEqual(v.removed, [7]);
  });
});

test("recording: a page script that is not ready yet is asked again", async () => {
  const v = videoHarness({ replies: [new Error("Receiving end does not exist"), { ok: true, lines: ["[0:01] hi"], note: "" }] });
  await withTabs(v, async (h) => {
    const r = await h.send({ action: "teamsVideo", url: REC });
    assert.equal(r.ok, true);
    assert.equal(v.sent.length, 2);
  });
});

test("recording: nothing drawn in the background tab is tried once more in front", async () => {
  const v = videoHarness({ replies: [{ ok: true, lines: [], note: "No transcript found on this recording (x)." }, { ok: true, lines: ["[0:09] now"], note: "" }] });
  await withTabs(v, async (h) => {
    const r = await h.send({ action: "teamsVideo", url: REC });
    assert.deepEqual(JSON.parse(JSON.stringify(r.lines)), ["[0:09] now"]);
    assert.deepEqual(v.created.map((c) => c.active), [false, true]);
    assert.deepEqual(v.removed, [7, 7]);
  });
});

test("a running transcript pass is not marked done by a rebuild, and another course cannot stop it", async () => {
  const h = harness({ onNative: () => {} }); // the helper never answers
  const video = (id) => ({ type: "lecture", title: "L", source_url: "u" + id, videos: [{ url: "https://player.vimeo.com/video/" + id }] });
  h.store["crawl:1"] = { courseId: "1", status: "done", pages: [video(111)] };
  h.store["crawl:2"] = { courseId: "2", status: "transcribing", pages: [video(222)] };
  await h.send({ action: "transcribeStart", courseId: "1" });
  await new Promise((r) => setTimeout(r, 50));
  const rebuilt = await h.send({ action: "bundleRebuild", courseId: "1" });
  assert.equal(rebuilt.status, "transcribing");
  await h.send({ action: "transcribeCancel", courseId: "2" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(h.store["crawl:1"].status, "transcribing");
  await h.send({ action: "transcribeCancel", courseId: "1" });
});

// Fake helper: answers uploads and pictures, and records what was asked.
function laneHelper(log, ramGb) {
  return (msg, reply) => {
    log.push(msg.cmd);
    if (msg.cmd === "info") return ramGb ? reply({ id: msg.id, ok: true, ramGb }) : reply({ id: msg.id, ok: false, error: "unknown command info" });
    if (msg.cmd === "ocr") return setTimeout(() => reply({ id: msg.id, ok: true, text: "words" }), 5);
    // The long video is still running; pictures must not wait for it.
    if (msg.cmd === "transcript") return setTimeout(() => reply({ id: msg.id, ok: true, text: "talk" }), 80);
  };
}
const mixedCrawl = () => ({
  courseId: "7", status: "transcribing", pages: [Object.assign(page("https://elearning.htu.edu.jo/mod/page/view.php?id=1", "Lecture"), {
    videos: [{ url: "https://player.vimeo.com/video/111" }],
    attachments: [{ name: "a.png", url: "https://elearning.htu.edu.jo/pluginfile.php/1/a.png" }],
  })],
});

test("a roomy computer reads pictures beside the video, each in its own helper", async () => {
  const log = [];
  const h = harness({ onNative: laneHelper(log, 15.8), sandbox: { navigator: { hardwareConcurrency: 12 } } });
  h.store["crawl:7"] = mixedCrawl();
  await h.send({ action: "bundleRebuild", courseId: "7" }); // cut-off pass: carries on
  await until(() => h.store["crawl:7"].status === "done");
  assert.equal(h.nativeName.length, 2);
  assert.ok(h.store["tx:111"]);
  assert.ok(!Object.keys(h.store).some((k) => k.startsWith("try:")));
});

for (const [name, ramGb] of [["8 GB of memory", 7.8], ["an older helper that cannot say its memory", 0]]) {
  test("one lane on a many-thread computer with " + name, async () => {
    const log = [];
    const h = harness({ onNative: laneHelper(log, ramGb), sandbox: { navigator: { hardwareConcurrency: 8 } } });
    h.store["crawl:7"] = mixedCrawl();
    await h.send({ action: "bundleRebuild", courseId: "7" });
    await until(() => h.store["crawl:7"].status === "done");
    assert.equal(h.nativeName.length, 1);
    assert.ok(h.store["tx:111"]);
    assert.ok(log.includes("ocr"));
  });
}

test("a job that was cut off three times is skipped until the student asks again", async () => {
  const log = [];
  const h = harness({ onNative: laneHelper(log) });
  h.store["crawl:7"] = mixedCrawl();
  h.store["try:111"] = 3;
  await h.send({ action: "bundleRebuild", courseId: "7" });
  await until(() => h.store["crawl:7"].status === "done");
  assert.ok(!log.includes("transcript"));
  assert.match(h.store["crawl:7"].transcribeNote, /skipped/);
  await h.send({ action: "transcribeStart", courseId: "7", manual: true });
  await until(() => !!h.store["tx:111"]);
});

test("a failed capture is tried again on the next visit, not at once", () => {
  const { shouldAutoStart } = require("../extension/lib/auto-rule.js");
  const now = Date.parse("2026-01-01T10:00:00Z");
  const failed = (secondsAgo) => ({ status: "error", updatedAt: new Date(now - secondsAgo * 1000).toISOString() });
  assert.equal(shouldAutoStart(failed(300), true, 24, now, "1"), true);
  assert.equal(shouldAutoStart(failed(5), true, 24, now, "1"), false);
  assert.equal(shouldAutoStart({ status: "cancelled" }, true, 24, now, "1"), false);
});

test("videos are transcribed while the course is still being read; eLearning files wait", async () => {
  const asked = [];
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd !== "transcript") return;
      asked.push(msg.video.id);
      reply({ id: msg.id, ok: true, text: "Said early.", source: "whisper:small" });
    },
  });
  await h.send({ action: "crawlReset", courseId: "50" });
  await h.send({ action: "crawlPage", courseId: "50", page: videoPage() });
  await until(() => h.store["tx:1098115072"]);
  let crawl = await h.send({ action: "crawlGet", courseId: "50" });
  assert.equal(crawl.status, "running", "still reading");
  assert.equal(crawl.tr.video.pct, 100);
  await h.send({ action: "crawlDone", courseId: "50" });
  await until(() => h.store["crawl:50"].status === "done" && h.store["bundle:50"]);
  assert.deepEqual(asked, ["1098115072"]);
  assert.match(h.store["bundle:50"].markdown, /Said early\./);
});

test("cancelling the reading also stops the pass that was running beside it", async () => {
  const h = harness({ onNative: () => {} });
  await h.send({ action: "crawlReset", courseId: "51" });
  await h.send({ action: "crawlPage", courseId: "51", page: videoPage() });
  await until(() => h.store["crawlprog:51"] && h.store["crawlprog:51"].tr);
  await h.send({ action: "crawlCancel", courseId: "51" });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(h.store["crawl:51"].status, "cancelled");
});

test("the videos bar is recorded even when every video was transcribed before", async () => {
  const h = harness({ onNative: () => {} });
  h.store["tx:1098115072"] = { id: "1098115072", text: "Cached.", source: "whisper:small" };
  await h.send({ action: "crawlReset", courseId: "52" });
  await h.send({ action: "crawlPage", courseId: "52", page: videoPage() });
  assert.equal((await h.send({ action: "crawlGet", courseId: "52" })).tr.video.done, 1);
  await h.send({ action: "crawlDone", courseId: "52" });
  await until(() => h.store["crawl:52"].status === "done" && h.store["bundle:52"]);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await h.send({ action: "crawlGet", courseId: "52" })).tr.video.total, 1);
});

test("a progress step does not rewrite the course's pages", async () => {
  const h = harness({});
  await h.send({ action: "crawlReset", courseId: "60" });
  await h.send({ action: "crawlPage", courseId: "60", page: page("u1", "One") });
  const saved = h.store["crawl:60"];
  await h.send({ action: "crawlProgress", courseId: "60", done: 1, total: 2, current: "Two" });
  assert.equal(h.store["crawl:60"], saved, "the course record was written again");
  assert.equal(h.store["crawlprog:60"].current, "Two");
  const crawl = await h.send({ action: "crawlGet", courseId: "60" });
  assert.deepEqual([crawl.done, crawl.pages.length], [1, 1]);
  await h.send({ action: "crawlClear", courseId: "60" });
  assert.ok(!Object.keys(h.store).some((k) => k.startsWith("crawl")));
});

test("unticked weeks are not transcribed, and the choice survives reading the course again", async () => {
  const h = harness();
  const at = "https://elearning.htu.edu.jo/mod/page/view.php?id=1";
  await h.send({ action: "crawlReset", courseId: "77" });
  await h.send({ action: "crawlPage", courseId: "77", page: { type: "course_home", source_url: "https://elearning.htu.edu.jo/course/view.php?id=77", markdown: "## Week 1\n\n- [Intro](" + at + ")", videos: [] } });
  await h.send({ action: "crawlWeeks", courseId: "77", skip: ["Week 1"] });
  const again = await h.send({ action: "crawlReset", courseId: "77" });
  assert.deepEqual(Array.from(again.skipWeeks), ["Week 1"]);
});

test("opening the browser reminds about an old reader on the icon, without starting it or opening tabs", async () => {
  for (const outdated of [true, false]) {
    const opened = [];
    const h = harness({ extra: { tabs: { create: (o) => { opened.push(o.url); return Promise.resolve({ id: 1 }); }, query: async () => [] } } });
    h.store.helperOutdated = outdated;
    h.startup.forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(h.badgeCalls.some((c) => c.text === "NEW"), outdated);
    assert.equal(h.nativeName.length, 0);
    assert.equal(opened.length, 0);
  }
});

test("a downloaded update is offered; one only found in the store is not", async () => {
  const h = harness();
  assert.equal(h.store.updateReady, undefined);
  h.chrome.updateAvailable({ version: "9.0.0" });
  await until(() => h.store.updateReady === "9.0.0");
});

test("a reader newer than the extension is noted for the popup", async () => {
  const h = harness({
    extra: { tabs: { create: () => {} } },
    onNative: (msg, reply) => reply({ id: msg.id, ok: true, version: 12 }),
  });
  h.fireInstalled({ reason: "update", previousVersion: "0.16.9" });
  await until(() => "readerNewer" in h.store);
  assert.equal(h.store.readerNewer, true);
});

test("a video that fails keeps its reason and fix, and a later success clears it", async () => {
  let fail = true;
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd !== "transcript") return reply({ id: msg.id, ok: true });
      if (fail) return reply({ id: msg.id, ok: false, error: "could not download audio: ERROR: Private video" });
      reply({ id: msg.id, ok: true, text: "Now it works.", source: "whisper:small" });
    },
  });
  await h.send({ action: "crawlReset", courseId: "81" });
  await h.send({ action: "crawlPage", courseId: "81", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "81" });
  await until(() => h.store["txerr:1098115072"] && h.store["crawl:81"].status === "done");
  const failed = h.store["txerr:1098115072"];
  assert.equal(failed.name, "Key Concepts");
  assert.match(failed.title, /private/i);
  assert.match(failed.fix, /lecturer/i);
  await until(() => h.store["bundle:81"] && /Reason: The video is private\./.test(h.store["bundle:81"].markdown));

  fail = false;
  await h.send({ action: "transcribeStart", courseId: "81" });
  await until(() => h.store["tx:1098115072"] && !h.store["txerr:1098115072"]);
});

test("a 404 on one video does not stop the pass for the others", async () => {
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd !== "transcript") return reply({ id: msg.id, ok: true });
      if (msg.video.id === "111") return reply({ id: msg.id, ok: false, error: "could not download audio: ERROR: [vimeo] 111: Unable to download webpage: HTTP Error 404: Not Found" });
      reply({ id: msg.id, ok: true, text: "Second video words.", source: "whisper:small" });
    },
  });
  const p = videoPage("https://player.vimeo.com/video/111");
  p.videos.push({ tag: "iframe", url: "https://player.vimeo.com/video/222" });
  await h.send({ action: "crawlReset", courseId: "82" });
  await h.send({ action: "crawlPage", courseId: "82", page: p });
  await h.send({ action: "crawlDone", courseId: "82" });
  await until(() => h.store["tx:222"] && h.store["txerr:111"]);
  assert.equal(h.store["crawl:82"].transcribeError, undefined);
});

test("the finished course file does not say videos are still being turned into text", async () => {
  const h = harness({
    onNative: (msg, reply) => reply(msg.cmd !== "transcript" ? { id: msg.id, ok: true } : { id: msg.id, ok: false, error: "could not download audio" }),
  });
  await h.send({ action: "crawlReset", courseId: "84" });
  await h.send({ action: "crawlPage", courseId: "84", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "84" });
  await until(() => h.store["crawl:84"].status === "done" && h.store["crawl:84"].transcribeNote);
  assert.match(h.store["bundle:84"].markdown, /1 video has no transcript yet/);
  assert.doesNotMatch(h.store["bundle:84"].markdown, /still being turned into text/);
});

test("finishing the reading does not erase what the video pass just wrote", async () => {
  const h = harness({ onNative: () => {} });
  await h.send({ action: "crawlReset", courseId: "83" });
  h.store["crawl:83"] = Object.assign({}, h.store["crawl:83"], { pages: [videoPage()] });
  let once = true;
  Object.defineProperty(h.store, "tx:1098115072", { configurable: true, enumerable: true, get: () => {
    if (once) { once = false; h.store["crawl:83"] = Object.assign({}, h.store["crawl:83"], { transcribeError: "written by the pass" }); }
    return undefined;
  } });
  await h.send({ action: "crawlDone", courseId: "83" });
  assert.equal(h.store["crawl:83"].transcribeError, "written by the pass");
});

test("deleting a course also deletes why its videos failed", async () => {
  const h = harness();
  h.store["crawl:85"] = { courseId: "85", status: "done", pages: [videoPage()] };
  h.store["txerr:1098115072"] = { name: "x", title: "t", fix: "f" };
  await h.send({ action: "crawlClear", courseId: "85" });
  assert.equal(h.store["txerr:1098115072"], undefined);
});

test("a version 10 reader is asked to update after the extension updates", async () => {
  const opened = [];
  const h = harness({ extra: { tabs: { create: (o) => opened.push(o.url) } }, onNative: (msg, reply) => reply({ id: msg.id, ok: true, version: 10 }) });
  h.fireInstalled({ reason: "update", previousVersion: "0.19.0" });
  await until(() => opened.length);
  assert.match(opened[0], /setup\/index\.html#install$/);
});

test("a YouTube page: the words are made in the background, then handed over", async () => {
  const asked = [];
  const h = harness({ onNative: (msg, reply) => { asked.push(msg); reply({ id: msg.id, ok: true, text: "Hello class.", source: "youtube-captions" }); } });
  const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  assert.equal((await h.send({ action: "webVideo", url })).state, "working");
  await until(() => h.store["tx:yt_dQw4w9WgXcQ"]);
  const r = await h.send({ action: "webVideo", url });
  assert.deepEqual([r.state, r.text], ["done", "Hello class."]);
  assert.equal(asked.length, 1);
  assert.equal((await h.send({ action: "webVideo", url: "https://example.com/" })).state, "none");
});

test("a YouTube page: a failure is told once with its fix, then can be tried again", async () => {
  const h = harness({ onNative: (msg, reply) => reply({ id: msg.id, ok: false, error: "could not download audio: ERROR: Private video" }) });
  const url = "https://youtu.be/dQw4w9WgXcQ";
  await h.send({ action: "webVideo", url });
  await until(() => h.store["txerr:yt_dQw4w9WgXcQ"]);
  const r = await h.send({ action: "webVideo", url });
  assert.equal(r.state, "error");
  assert.match(r.title, /private/i);
  // "Already told" is stored: an MV3 worker restarted in between must still retry.
  assert.equal(h.store["txerr:yt_dQw4w9WgXcQ"].told, true);
  assert.ok(h.store["txerr:yt_dQw4w9WgXcQ"].steps);
  assert.equal((await h.send({ action: "webVideo", url })).state, "working");
});

test("a video that failed on a network hiccup is tried again by itself", async () => {
  let calls = 0;
  const h = harness({
    onNative: (msg, reply) => {
      if (msg.cmd !== "transcript") return reply({ id: msg.id, ok: true });
      calls += 1;
      if (calls === 1) return reply({ id: msg.id, ok: false, error: "could not download audio: connection timed out" });
      reply({ id: msg.id, ok: true, text: "Second try.", source: "whisper:small" });
    },
  });
  await h.send({ action: "crawlReset", courseId: "83" });
  await h.send({ action: "crawlPage", courseId: "83", page: videoPage() });
  await h.send({ action: "crawlDone", courseId: "83" });
  await until(() => h.store["tx:1098115072"], 6000);
  assert.equal(calls, 2);
  assert.equal(h.store["txerr:1098115072"], undefined);
});

test("review: a reply that leaves a transcript pending gives it a fresh first-progress deadline", async () => {
  const armed = [];
  let answer;
  const h = harness({
    onNative: (msg, reply) => { if (msg.cmd === "info") answer = () => reply({ id: msg.id, ok: true }); },
    sandbox: { setTimeout: (fn, ms) => { armed.push(ms); const t = setTimeout(fn, ms); t.unref(); return t; } },
  });
  const session = h.context.openSession();
  const info = session.request({ cmd: "info" });
  const talk = session.request({ cmd: "transcript" }).catch(() => {});
  const before = armed.filter((ms) => ms === 60 * 60 * 1000).length;
  answer();
  await info;
  assert.equal(armed.filter((ms) => ms === 60 * 60 * 1000).length, before + 1);
  session.close();
  await talk;
});

test("Continue right after Stop queues the videos again, though the old pass has not ended", async () => {
  const h = harness({ onNative: () => {} }); // the reader never answers
  h.store["crawl:40"] = { courseId: "40", courseTitle: "A", status: "done", pages: [videoPage("https://player.vimeo.com/video/111")] };
  assert.equal((await h.send({ action: "transcribeStart", courseId: "40", manual: true })).queued, true);
  await h.send({ action: "transcribeCancel", courseId: "40" });
  assert.equal((await h.send({ action: "transcribeStart", courseId: "40", manual: true })).queued, true);
});

test("the helper setup clears the no-picture-reader mark on a stopped course too", async () => {
  const h = harness({ onNative: (msg, reply) => reply({ id: msg.id, ok: true, text: "words" }) });
  h.store["crawl:41"] = { courseId: "41", courseTitle: "B", status: "cancelled", ocrOff: true, pages: [videoPage("https://player.vimeo.com/video/222")] };
  const r = await h.send({ action: "transcribeAll" });
  assert.equal(h.store["crawl:41"].ocrOff, undefined);
  assert.equal(r.queued.length, 0);
});
