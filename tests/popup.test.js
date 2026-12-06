const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const CRAWL = {
  courseId: "8356",
  courseTitle: "Networking-Fall/27 (All sections)",
  status: "done",
  pages: [
    { type: "lecture", title: "Key Concepts", source_url: "https://e/1", markdown: "Body.", videos: [{ tag: "iframe", url: "https://vimeo.com/1" }], attachments: [], deadlines: [] },
    { type: "lecture", title: "Switches", source_url: "https://e/2", markdown: "More.", videos: [], attachments: [], deadlines: [] },
  ],
  done: 2,
  total: 2,
  current: "",
};

// Loads popup.html + its scripts with a stubbed extension API.
function popup(opts) {
  const o = opts || {};
  const dom = new JSDOM(read("extension/popup/popup.html"), {
    url: "https://elearning.htu.edu.jo/course/view.php?id=8356",
    runScripts: "outside-only",
  });
  const w = dom.window;
  const channel = [];
  const storageListeners = [];
  const blobs = [];
  w.fetch = async (url) => ({ ok: true, text: async () => "PACK:" + url });
  w.URL.createObjectURL = (blob) => { blobs.push(blob); return "blob:stub" + blobs.length; };
  w.URL.revokeObjectURL = () => {};
  Object.assign(w.navigator, { clipboard: { writeText: async (t) => channel.push(["clip", t]) } });
  w.chrome = {
    runtime: {
      getURL: (p) => p,
      sendMessage: async (msg) => {
        if (msg.action === "crawlGet") return o.crawl === undefined ? CRAWL : o.crawl;
        if (msg.action === "transcribeCancel") return o.cancelReply || { ...CRAWL, status: "done", transcriptCount: 1 };
        if (msg.action === "bundleGet") return o.bundle || null;
        return { ok: true };
      },
      openOptionsPage: () => {},
    },
    tabs: {
      query: async () => [{ id: 7, url: o.url || "https://elearning.htu.edu.jo/course/view.php?id=8356" }],
      reload: (id) => { channel.push(["tabs.reload", id]); return Promise.resolve(); },
      sendMessage: (tabId, msg) => {
        channel.push(["tab", msg]);
        return o.tabSendMessage ? o.tabSendMessage(msg) : Promise.resolve(o.tabReply || { ok: true });
      },
      create: (opts) => { channel.push(["tabs.create", opts]); return Promise.resolve({ id: 9 }); },
    },
    storage: {
      local: {
        get: async (key) => {
          if (Array.isArray(key)) {
            const out = {};
            key.forEach((k) => { if (o.local && k in o.local) out[k] = o.local[k]; });
            return out;
          }
          if (o.local && key in o.local) return { [key]: o.local[key] };
          return {};
        },
      },
      sync: { get: async () => ({ profile: { major: "CS", courses: "bps" } }) },
      onChanged: { addListener: (fn) => storageListeners.push(fn) },
    },
  };
  ["extension/lib/video-list.js", "extension/lib/transcripts.js", "extension/lib/errors.js", "extension/lib/bundle.js", "extension/popup/popup.js"].forEach((f) => w.eval(read(f)));
  const download = [];
  w.HTMLAnchorElement.prototype.click = function () { download.push(this.download); };
  return { w, dom, channel, storageListeners, download, blobs, text: (id) => w.document.getElementById(id).textContent };
}

const tick = (w) => new Promise((r) => w.setTimeout(r, 25));

test("popup shows crawl controls and stored stats on a course page", async () => {
  const p = popup();
  await tick(p.w);
  assert.equal(p.text("crawl"), "Re-crawl course");
  assert.equal(p.text("crawlbar"), "Crawled: 2 pages, 1 video, 0 deadlines, 0 files.");
  assert.equal(p.w.document.getElementById("bundle").disabled, false);
});

test("non-course pages hide crawl and bundle buttons", async () => {
  const p = popup({ url: "https://elearning.htu.edu.jo/mod/page/view.php?id=1" });
  await tick(p.w);
  assert.equal(p.w.document.getElementById("crawl").style.display, "none");
  assert.equal(p.w.document.getElementById("bundle").style.display, "none");
});

test("live storage updates re-render progress", async () => {
  const p = popup({ crawl: null });
  await tick(p.w);
  assert.equal(p.text("crawl"), "Crawl course");
  assert.equal(p.w.document.getElementById("bundle").disabled, true);

  p.storageListeners.forEach((fn) =>
    fn({ "crawl:8356": { newValue: { ...CRAWL, status: "running", done: 1, total: 2, current: "Key Concepts" } } }, "local")
  );
  assert.equal(p.text("crawl"), "Cancel crawl");
  assert.equal(p.text("crawlbar"), "Crawling course pages…");
  assert.equal(p.text("pct"), "50%");
  assert.equal(p.text("progtxt"), "1/2 — Key Concepts");
  assert.equal(p.w.document.getElementById("progress").style.display, "");
  assert.equal(p.w.document.getElementById("progfill").style.width, "50%");
  assert.equal(p.w.document.getElementById("progressbar").getAttribute("aria-valuenow"), "50");
  assert.equal(p.w.document.getElementById("crawl").getAttribute("aria-busy"), "true");
  assert.equal(p.w.document.getElementById("crawl").disabled, false, "cancel stays available");
  assert.equal(p.w.document.getElementById("bundle").disabled, true);
  assert.equal(p.w.document.getElementById("vid").disabled, true);
  assert.equal(p.w.document.getElementById("tx").disabled, true);

  p.storageListeners.forEach((fn) => fn({ "crawl:8356": { newValue: CRAWL } }, "local"));
  assert.equal(p.w.document.getElementById("progress").style.display, "none");
  assert.equal(p.w.document.getElementById("crawl").getAttribute("aria-busy"), "false");
  assert.equal(p.w.document.getElementById("bundle").disabled, false);
  assert.equal(p.w.document.getElementById("vid").disabled, false);
});

test("crawl button starts a fresh crawl when the last one finished", async () => {
  const p = popup();
  await tick(p.w);
  await p.w.document.getElementById("crawl").onclick();
  const start = p.channel.find((c) => c[0] === "tab" && c[1].action === "crawlStart");
  assert.ok(start);
  assert.equal(start[1].courseId, "8356");
  assert.equal(start[1].resume, false);
  assert.equal(start[1].skip.length, 0);
});

test("rapid crawl clicks send only one start", async () => {
  const p = popup();
  await tick(p.w);
  const button = p.w.document.getElementById("crawl");
  const first = button.onclick();
  assert.equal(button.disabled, true);
  assert.equal(p.text("crawl"), "Starting crawl…");
  await button.onclick();
  await first;
  await tick(p.w);
  const starts = p.channel.filter((c) => c[0] === "tab" && c[1].action === "crawlStart");
  assert.equal(starts.length, 1);
});

test("a course page that never acknowledges the crawl times out and recovers", async () => {
  const p = popup({ tabSendMessage: () => new Promise(() => {}) });
  await tick(p.w);
  const button = p.w.document.getElementById("crawl");
  await button.onclick();
  assert.equal(button.disabled, true);
  assert.equal(p.text("progtxt"), "Starting — Contacting the course page…");
  p.w.crawlStartTimedOut(1);
  assert.equal(button.disabled, false);
  assert.equal(p.text("crawl"), "Reload course page");
  assert.match(p.text("s"), /Reload it, then click Crawl again/);
  await button.onclick();
  assert.deepEqual(p.channel.find((c) => c[0] === "tabs.reload"), ["tabs.reload", 7]);
});

test("cancelled crawl resumes without refetching stored pages", async () => {
  const p = popup({ crawl: { ...CRAWL, status: "cancelled" } });
  await tick(p.w);
  assert.equal(p.text("crawl"), "Resume crawl");
  await p.w.document.getElementById("crawl").onclick();
  const start = p.channel.find((c) => c[0] === "tab" && c[1].action === "crawlStart");
  assert.equal(start[1].resume, true);
  assert.equal(start[1].skip.join(","), "https://e/1,https://e/2");
});

test("bundle button downloads one markdown file with the context pack", async () => {
  const p = popup();
  await tick(p.w);
  await p.w.document.getElementById("bundle").onclick();
  await tick(p.w);
  assert.deepEqual(p.download, ["networking-fall-27-all-sections-bundle.md"]);
  assert.match(p.text("s"), /Bundle: 2 pages/);
});

test("bundle button refuses before a crawl exists", async () => {
  const p = popup({ crawl: null });
  await tick(p.w);
  await p.w.document.getElementById("bundle").onclick();
  assert.equal(p.text("s"), "Crawl the course first.");
  assert.deepEqual(p.download, []);
});

test("course video list merges videos from every crawled page", async () => {
  const p = popup();
  await tick(p.w);
  await p.w.document.getElementById("vid").onclick();
  await tick(p.w);
  assert.deepEqual(p.download, ["found_videos.txt"]);
  assert.match(p.text("s"), /1 link\(s\)/);
});

test("transcribing state shows progress and cancels the transcript pass", async () => {
  const crawl = { ...CRAWL, status: "transcribing", updatedAt: new Date().toISOString(), tr: { done: 1, total: 3, current: "Switches" } };
  const sent = [];
  const p = popup({ crawl });
  await tick(p.w);
  assert.equal(p.text("crawl"), "Cancel transcript");
  assert.equal(p.text("crawlbar"), "Transcribing videos locally… you can close this popup.");
  assert.equal(p.text("pct"), "33%");
  assert.equal(p.text("progtxt"), "1/3 — Switches");
  assert.equal(p.w.document.getElementById("progressbar").getAttribute("aria-label"), "Transcript progress");
  assert.equal(p.w.document.getElementById("crawl").disabled, false, "cancel stays available");
  assert.equal(p.w.document.getElementById("bundle").disabled, true);

  const orig = p.w.chrome.runtime.sendMessage;
  p.w.chrome.runtime.sendMessage = async (msg) => { sent.push(msg); return orig(msg); };
  await p.w.document.getElementById("crawl").onclick();
  assert.ok(sent.some((m) => m.action === "transcribeCancel" && m.courseId === "8356"));
});

test("bundle download reuses the stored bundle with transcripts", async () => {
  const stored = { courseId: "8356", builtAt: "x", transcripts: 1, size: 12, markdown: "STORED BUNDLE" };
  const p = popup({ local: { "bundle:8356": stored } });
  await tick(p.w);
  await p.w.document.getElementById("bundle").onclick();
  await tick(p.w);
  assert.deepEqual(p.download, ["networking-fall-27-all-sections-bundle.md"]);
  assert.match(p.text("s"), /1 transcripts/);
});

test("single-page copy embeds cached transcript under its video", async () => {
  const p = popup({
    tabReply: {
      type: "lecture",
      title: "Key Concepts",
      source_url: "https://e/1",
      markdown: "Body.",
      videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/1" }],
      attachments: [],
      deadlines: [],
    },
    local: { "tx:1": { id: "1", text: "hello class", source: "whisper:small" } },
  });
  await tick(p.w);
  await p.w.document.getElementById("copy").onclick();
  await tick(p.w);
  const clipboard = p.channel.find((c) => c[0] === "clip");
  assert.ok(clipboard, "copy to clipboard was called");
  const md = clipboard[1];
  assert.match(md, /#### Transcript — Key Concepts/);
  assert.match(md, /_Source: whisper:small_/);
  assert.match(md, /hello class/);
});

test("rapid copy clicks extract and copy only once", async () => {
  const p = popup({
    tabReply: {
      type: "lecture",
      title: "Key Concepts",
      source_url: "https://e/1",
      markdown: "Body.",
      videos: [],
      attachments: [],
      deadlines: [],
    },
  });
  await tick(p.w);
  const button = p.w.document.getElementById("copy");
  const first = button.onclick();
  assert.equal(button.disabled, true);
  const second = button.onclick();
  await Promise.all([first, second]);
  await tick(p.w);
  assert.equal(p.channel.filter((c) => c[0] === "tab" && c[1].action === "extract").length, 1);
  assert.equal(p.channel.filter((c) => c[0] === "clip").length, 1);
});

test("rapid bundle clicks produce only one download", async () => {
  const p = popup();
  await tick(p.w);
  const button = p.w.document.getElementById("bundle");
  const first = button.onclick();
  assert.equal(button.disabled, true);
  const second = button.onclick();
  await Promise.all([first, second]);
  await tick(p.w);
  assert.equal(p.download.length, 1);
});

test("unchecking the context pack rebuilds instead of reusing the stored bundle", async () => {
  const stored = { courseId: "8356", builtAt: "x", transcripts: 1, size: 12, markdown: "STORED BUNDLE" };
  const p = popup({ local: { "bundle:8356": stored } });
  await tick(p.w);
  p.w.document.getElementById("pack").checked = false;
  await p.w.document.getElementById("bundle").onclick();
  await tick(p.w);
  const blobArg = p.download.length;
  assert.equal(blobArg, 1);
  assert.doesNotMatch(p.text("s"), /STORED/);
  assert.match(p.text("s"), /Bundle: 2 pages/);
});

test("transcripts export downloads every checked video with its text", async () => {
  const p = popup({ local: { "tx:1": { id: "1", text: "hello class", source: "whisper:small" } } });
  await tick(p.w);
  assert.equal(p.w.document.getElementById("tx").style.display, "");
  const box = p.w.document.getElementById("videopick");
  assert.equal(box.style.display, "");
  assert.equal(box.querySelectorAll(".txpick").length, 1);
  assert.equal(box.querySelectorAll(".txpick")[0].checked, true);

  await p.w.document.getElementById("tx").onclick();
  await tick(p.w);
  assert.deepEqual(p.download, ["networking-fall-27-all-sections-transcripts.md"]);
  const md = await p.blobs[0].text();
  assert.match(md, /^type: transcripts$/m);
  assert.match(md, /^transcribed: 1$/m);
  assert.match(md, /hello class/);
  assert.match(md, /## 1\. Key Concepts/);
});

test("unchecking every video blocks the transcripts export", async () => {
  const p = popup({ local: { "tx:1": { id: "1", text: "hello", source: "whisper:small" } } });
  await tick(p.w);
  p.w.document.querySelector(".txpick").click();
  await p.w.document.getElementById("tx").onclick();
  await tick(p.w);
  assert.deepEqual(p.download, []);
  assert.equal(p.text("s"), "Pick at least one video.");
});

test("transcriber problems are surfaced in the popup", async () => {
  const p = popup({ crawl: { ...CRAWL, transcribeError: "Specified native messaging host not found." } });
  await tick(p.w);
  assert.match(p.text("crawlbar"), /Transcripts: Transcript helper not installed/);
  assert.match(p.text("crawlbar"), /Transcript helper setup/);
  assert.match(p.w.document.getElementById("crawlbar").title, /native messaging host not found/i);
  assert.ok(p.w.document.getElementById("setup").classList.contains("attn"));
});

test("setup button opens the install page in a tab", async () => {
  const p = popup();
  await tick(p.w);
  await p.w.document.getElementById("setup").onclick();
  const created = p.channel.find((c) => c[0] === "tabs.create");
  assert.ok(created);
  assert.match(created[1].url, /install\/index\.html$/);
});
