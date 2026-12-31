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
      getManifest: (o.version || o.manifest) ? () => Object.assign({ version: o.version }, o.manifest) : undefined,
      sendMessage: async (msg) => {
        if (msg.action === "crawlGet") return o.crawl === undefined ? CRAWL : o.crawl;
        if (msg.action === "transcribeCancel") return o.cancelReply || { ...CRAWL, status: "done", transcriptCount: 1 };
        if (msg.action === "bundleGet") return o.bundle || null;
        return { ok: true };
      },
      openOptionsPage: () => channel.push(["options"]),
    },
    permissions: o.permissions && {
      contains: async () => o.permissions.granted,
      request: async (req) => { channel.push(["permissions.request", req.origins]); o.permissions.granted = o.permissions.allow; return o.permissions.allow; },
      remove: async (req) => { channel.push(["permissions.remove", req.origins]); o.permissions.granted = false; return true; },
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
    scripting: { executeScript: async (inj) => { channel.push(["executeScript", inj]); return []; } },
    storage: {
      local: {
        get: async (key) => {
          if (key === null) return { ...(o.local || {}) };
          if (Array.isArray(key)) {
            const out = {};
            key.forEach((k) => { if (o.local && k in o.local) out[k] = o.local[k]; });
            return out;
          }
          if (o.local && key in o.local) return { [key]: o.local[key] };
          return {};
        },
      },
      sync: { get: async () => ({ profile: Object.assign({ major: "CS", courses: "bps" }, o.profile || {}) }) },
      onChanged: { addListener: (fn) => storageListeners.push(fn) },
    },
  };
  w.setInterval = () => 0; // the slow-step clock would keep the test process alive
  ["extension/lib/site.js", "extension/lib/video-list.js", "extension/lib/transcripts.js", "extension/lib/errors.js", "extension/lib/terms.js", "extension/lib/bundle.js", "extension/lib/planner.js", "extension/lib/ai-sites.js", "extension/lib/progress.js", "extension/lib/updates.js", "extension/popup/popup.js"].forEach((f) => w.eval(read(f)));
  const download = [];
  w.HTMLAnchorElement.prototype.click = function () { download.push(this.download); };
  return { w, dom, channel, storageListeners, download, blobs, text: (id) => w.document.getElementById(id).textContent };
}

const tick = (w) => new Promise((r) => w.setTimeout(r, 25));

test("popup shows crawl controls and stored stats on a course page", async () => {
  const p = popup();
  await tick(p.w);
  assert.equal(p.text("crawl"), "Read course again");
  assert.equal(p.text("crawlbar"), "Read: 2 pages, 1 video, 0 deadlines, 0 files.");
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
  assert.equal(p.text("crawl"), "Read course");
  assert.equal(p.w.document.getElementById("bundle").disabled, true);

  p.storageListeners.forEach((fn) =>
    fn({ "crawl:8356": { newValue: { ...CRAWL, status: "running", done: 1, total: 2, current: "Key Concepts" } } }, "local")
  );
  assert.equal(p.text("crawl"), "Stop reading");
  assert.equal(p.text("crawlbar"), "Reading course pages…");
  assert.equal(p.text("pct"), "50%");
  assert.equal(p.text("progtxt"), "1/2 — Key Concepts");
  assert.equal(p.w.document.getElementById("progress").style.display, "");
  assert.equal(p.w.document.getElementById("progfill").style.width, "50%");
  assert.equal(p.w.document.getElementById("progressbar").getAttribute("aria-valuenow"), "50");
  assert.equal(p.w.document.getElementById("crawl").getAttribute("aria-busy"), "true");
  assert.equal(p.w.document.getElementById("crawl").disabled, false, "cancel stays available");
  assert.equal(p.w.document.getElementById("bundle").disabled, true);
  assert.equal(p.w.document.getElementById("vid").disabled, true);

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
  assert.equal(p.text("crawl"), "Starting…");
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
  assert.match(p.text("s"), /Reload it, then press Read course again/);
  await button.onclick();
  assert.deepEqual(p.channel.find((c) => c[0] === "tabs.reload"), ["tabs.reload", 7]);
});

test("cancelled crawl resumes without refetching stored pages", async () => {
  const p = popup({ crawl: { ...CRAWL, status: "cancelled" } });
  await tick(p.w);
  assert.equal(p.text("crawl"), "Continue reading");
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
  assert.match(p.text("s"), /Saved the whole course as a file: 2 pages/);
});

test("bundle button refuses before a crawl exists", async () => {
  const p = popup({ crawl: null });
  await tick(p.w);
  await p.w.document.getElementById("bundle").onclick();
  assert.equal(p.text("s"), "Read the course first.");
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
  assert.equal(p.text("crawl"), "Stop transcripts");
  assert.equal(p.text("crawlbar"), "Turning videos into text on your computer…");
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
  assert.match(p.text("s"), /1 transcript,/);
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
  assert.match(p.text("s"), /Saved the whole course as a file: 2 pages/);
});

test("transcriber problems are surfaced in the popup", async () => {
  const p = popup({ crawl: { ...CRAWL, transcribeError: "Specified native messaging host not found." } });
  await tick(p.w);
  assert.match(p.text("crawlbar"), /Transcripts: The video reader is not installed/);
  assert.match(p.text("crawlbar"), /Install the video reader/);
  assert.match(p.w.document.getElementById("crawlbar").title, /native messaging host not found/i);
  assert.ok(p.w.document.getElementById("setup").classList.contains("attn"));
});

test("hero: crawled course offers one big Copy course button that copies the bundle", async () => {
  const p = popup({ local: { "tx:1": { text: "Said in the video." } } });
  await tick(p.w);
  assert.equal(p.text("heroTitle"), "Course ready");
  assert.equal(p.text("go"), "Copy course for AI");
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  const clip = p.channel.find((c) => c[0] === "clip");
  assert.ok(clip);
  assert.match(clip[1], /Key Concepts/);
  assert.match(p.text("s"), /paste it into your AI chat/i);
});

test("hero: uncrawled course starts the capture from the big button", async () => {
  const p = popup({ crawl: null });
  await tick(p.w);
  assert.equal(p.text("go"), "Capture course");
  await p.w.document.getElementById("go").onclick();
  assert.ok(p.channel.find((c) => c[0] === "tab" && c[1].action === "crawlStart"));
});

test("hero: running crawl shows percent and disables the big button", async () => {
  const p = popup({ crawl: { ...CRAWL, status: "running", done: 1, total: 4 } });
  await tick(p.w);
  assert.equal(p.text("heroTitle"), "Capturing course… 25%");
  assert.equal(p.w.document.getElementById("go").disabled, true);
  assert.equal(p.w.document.getElementById("heroFill").style.width, "25%");
});

test("hero: copy stays grey until videos and pictures are finished", async () => {
  const p = popup({ crawl: { ...CRAWL, status: "transcribing", updatedAt: new Date().toISOString(), tr: { done: 1, total: 2 } } });
  await tick(p.w);
  assert.equal(p.text("go"), "Copy course for AI");
  assert.match(p.text("heroTitle"), /Reading videos · 50%/);
  assert.equal(p.w.document.getElementById("go").disabled, true);
  assert.equal(p.w.document.getElementById("save").style.display, "none", "no half file either");
});

test("hero: non-HTU tab sends the student to eLearning", async () => {
  const p = popup({ url: "https://example.com/" });
  await tick(p.w);
  assert.equal(p.text("go"), "Open eLearning");
  await p.w.document.getElementById("go").onclick();
  assert.match(p.channel.find((c) => c[0] === "tabs.create")[1].url, /elearning\.htu\.edu\.jo/);
});

test("hero: activity page copies the page", async () => {
  const p = popup({ url: "https://elearning.htu.edu.jo/mod/page/view.php?id=1", tabReply: { type: "lecture", title: "T", source_url: "u", markdown: "B", videos: [], attachments: [], deadlines: [] } });
  await tick(p.w);
  assert.equal(p.text("go"), "Copy page for AI");
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  assert.ok(p.channel.find((c) => c[0] === "clip"));
});

test("opening the popup retries transcripts for videos that have none", async () => {
  const sent = [];
  const p = popup({ crawl: { ...CRAWL, transcribeError: "Specified native messaging host not found." } });
  const orig = p.w.chrome.runtime.sendMessage;
  p.w.chrome.runtime.sendMessage = async (m) => { sent.push(m.action); return orig(m); };
  await tick(p.w);
  // The first send (crawlGet) happened before the spy; the retry follows it.
  assert.ok(sent.includes("transcribeStart"));
  assert.equal(p.w.document.getElementById("txgo").style.display, "");
  assert.match(p.text("txgo"), /1 missing/);
});

test("a cached vimeo-captions transcript counts as missing, so Whisper re-runs it", async () => {
  const p = popup({ crawl: { ...CRAWL }, local: { "tx:1": { text: "phonetic english nonsense", source: "vimeo-captions" } } });
  await tick(p.w);
  assert.equal(p.w.document.getElementById("txgo").style.display, "");
  assert.match(p.text("txgo"), /1 missing/);
});

test("a manual stop is not auto-retried", async () => {
  const sent = [];
  const p = popup({ crawl: { ...CRAWL, transcribeNote: "Stopped by you; re-crawl to finish the rest." } });
  const orig = p.w.chrome.runtime.sendMessage;
  p.w.chrome.runtime.sendMessage = async (m) => { sent.push(m.action); return orig(m); };
  await tick(p.w);
  assert.ok(!sent.includes("transcribeStart"));
});

test("setup button opens the install step in a tab", async () => {
  const p = popup();
  await tick(p.w);
  await p.w.document.getElementById("setup").onclick();
  const created = p.channel.find((c) => c[0] === "tabs.create");
  assert.ok(created);
  assert.match(created[1].url, /setup\/index\.html#install$/);
});

test("semester planner button appears once a course is captured and copies all courses + SIS", async () => {
  const sis = { path: "/Schedule.aspx", title: "My Schedule", savedAt: "2026-12-05T08:00:00Z", md: "# SIS: My Schedule\n\n| Day | Course |\n|---|---|\n| Sun | Networking |\n" };
  // A date far enough in the future that the test never rot: the planner only
  // lists deadlines from 14 days ago onward, so a hard-coded past date fails
  // once real time passes it.
  const other = { courseId: "8348", courseTitle: "Business Process Support", status: "done",
    pages: [{ type: "assignment", title: "Activity 1", markdown: "", deadlines: ["Due: Thursday, 8 January 2099, 11:59 PM"] }] };
  const p = popup({ local: { "crawl:8356": CRAWL, "crawl:8348": other, "sis:/schedule.aspx": sis } });
  await tick(p.w); await tick(p.w);
  const btn = p.w.document.getElementById("plan");
  assert.notEqual(btn.style.display, "none");
  assert.match(btn.textContent, /2 courses/);
  btn.click();
  await tick(p.w); await tick(p.w);
  const clip = p.channel.filter((c) => c[0] === "clip").pop();
  assert.ok(clip, "plan copied");
  assert.match(clip[1], /type: semester_plan/);
  assert.match(clip[1], /PACK:packs\/semester-planner\.md/);
  assert.match(clip[1], /### Business Process Support/);
  assert.match(clip[1], /### Networking-Fall\/27/);
  assert.match(clip[1], /Due: Activity 1/);
  assert.match(clip[1], /### SIS: My Schedule/);
  assert.match(p.text("s"), /Semester plan copied \(2 courses/);
});

test("semester planner stays hidden with no captured course", async () => {
  const p = popup({ crawl: null, local: {} });
  await tick(p.w); await tick(p.w);
  assert.equal(p.w.document.getElementById("plan").style.display, "none");
});

// --- Every button: wired, and each one does its job -------------------------
const PAGE = { type: "lecture", title: "T", source_url: "u", markdown: "B", videos: [], attachments: [], deadlines: [] };

test("every button and link in the popup has a click handler", async () => {
  const p = popup();
  await tick(p.w);
  const ids = Array.from(p.w.document.querySelectorAll("button[id], a[id]")).map((el) => el.id);
  assert.ok(ids.length >= 15, "found " + ids.length + " controls");
  ids.forEach((id) => assert.equal(typeof p.w.document.getElementById(id).onclick, "function", id + " has no click handler"));
});

test("'Save as file' on a single page downloads it", async () => {
  const p = popup({ url: "https://elearning.htu.edu.jo/mod/page/view.php?id=1", tabReply: PAGE });
  await tick(p.w);
  p.w.document.getElementById("save").click();
  await tick(p.w); await tick(p.w);
  assert.deepEqual(p.download, ["htu-page.md"]);
});

test("'Save as file' on a captured course downloads the bundle", async () => {
  const p = popup();
  await tick(p.w); await tick(p.w);
  p.w.document.getElementById("save").click();
  await tick(p.w); await tick(p.w);
  assert.deepEqual(p.download, ["networking-fall-27-all-sections-bundle.md"]);
});

test("'Download page (.md)' downloads the current page", async () => {
  const p = popup({ url: "https://elearning.htu.edu.jo/mod/page/view.php?id=1", tabReply: PAGE });
  await tick(p.w);
  p.w.document.getElementById("dl").click();
  await tick(p.w); await tick(p.w);
  assert.deepEqual(p.download, ["htu-page.md"]);
});

test("'Download semester plan' downloads the plan; with no course it explains why", async () => {
  const p = popup({ local: { "crawl:8356": CRAWL } });
  await tick(p.w); await tick(p.w);
  p.w.document.getElementById("plandl").click();
  await tick(p.w); await tick(p.w);
  assert.deepEqual(p.download, ["htu-semester-plan.md"]);

  const empty = popup({ crawl: null, local: {} });
  await tick(empty.w);
  empty.w.document.getElementById("plandl").click();
  await tick(empty.w); await tick(empty.w);
  assert.deepEqual(empty.download, []);
  assert.match(empty.text("s"), /No course captured yet/);
});

test("transcript hint, setup, feedback and profile open the right pages", async () => {
  const p = popup();
  await tick(p.w);
  // Links get a real click event (the harness replaces <a>.click() to catch downloads).
  const press = (id) => p.w.document.getElementById(id).dispatchEvent(new p.w.MouseEvent("click", { bubbles: true, cancelable: true }));
  press("heroHint");
  p.w.document.getElementById("setup").click();
  press("fb");
  press("opt");
  const opened = p.channel.filter((c) => c[0] === "tabs.create").map((c) => c[1].url);
  assert.deepEqual(opened, ["setup/index.html#install", "setup/index.html#install", "https://courselens.mubx.dev/feedback"]);
  assert.ok(p.channel.some((c) => c[0] === "options"), "profile opens the options page");
});

test("on an SIS page the big button copies that page", async () => {
  const p = popup({ url: "https://sis.htu.edu.jo/schedule.aspx", crawl: null, tabReply: { md: "# SIS: Schedule\n", path: "/schedule.aspx", title: "Schedule" } });
  await tick(p.w);
  assert.equal(p.text("go"), "Copy this page for AI");
  p.w.document.getElementById("go").click();
  await tick(p.w); await tick(p.w);
  assert.ok(p.channel.some((c) => c[0] === "tab" && c[1].action === "sisMarkdown"));
  assert.ok(p.channel.some((c) => c[0] === "clip" && /# SIS: Schedule/.test(c[1])));
});

test("on the SIS course search the big button opens 'Search many courses'", async () => {
  const p = popup({ url: "https://sis.htu.edu.jo/Classes.aspx", crawl: null, tabReply: { ok: true } });
  p.w.close = () => p.channel.push(["closed"]);
  await tick(p.w);
  assert.equal(p.text("go"), "Search many courses");
  p.w.document.getElementById("go").click();
  await tick(p.w); await tick(p.w);
  assert.ok(p.channel.some((c) => c[0] === "tab" && c[1].action === "sisBatchOpen"));
});

test("SIS page opened before the extension loaded: a clear 'refresh' message", async () => {
  const p = popup({ url: "https://sis.htu.edu.jo/schedule.aspx", crawl: null, tabSendMessage: () => Promise.reject(new Error("Receiving end does not exist")) });
  await tick(p.w);
  p.w.document.getElementById("go").click();
  await tick(p.w); await tick(p.w);
  assert.match(p.text("s"), /Reload the SIS page/);
});

test("not on HTU: the big button opens eLearning", async () => {
  const p = popup({ url: "https://example.com/", crawl: null });
  await tick(p.w);
  p.w.document.getElementById("go").click();
  assert.ok(p.channel.some((c) => c[0] === "tabs.create" && /elearning\.htu\.edu\.jo\/my\//.test(c[1].url)));
});

test("Firefox: site access switched off shows Allow access, and granting it reloads the state", async () => {
  const p = popup({ permissions: { granted: false, allow: true } });
  await tick(p.w);
  assert.equal(p.text("heroTitle"), "Allow access to HTU sites");
  assert.equal(p.text("go"), "Allow access");
  p.w.document.getElementById("go").click();
  await tick(p.w, 50);
  assert.ok(p.channel.some((c) => c[0] === "permissions.request" && c[1].includes("https://sis.htu.edu.jo/*")));
  assert.notEqual(p.text("heroTitle"), "Allow access to HTU sites");
});

test("Firefox: refusing access explains why it is needed", async () => {
  const p = popup({ permissions: { granted: false, allow: false } });
  await tick(p.w);
  p.w.document.getElementById("go").click();
  await tick(p.w, 50);
  assert.match(p.text("s"), /Access was not allowed/);
});

test("after copying, one button opens the student's AI chat to paste", async () => {
  const p = popup({ profile: { ai: "chatgpt" } });
  await tick(p.w);
  assert.equal(p.w.document.getElementById("next").style.display, "none");
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  assert.equal(p.w.document.getElementById("next").style.display, "");
  assert.match(p.text("openai"), /^Open ChatGPT and paste \(Ctrl\+V\)$/);
  p.w.document.getElementById("openai").click();
  assert.ok(p.channel.some((c) => c[0] === "tabs.create" && c[1].url === "https://chatgpt.com/"));
});

test("after copying with no AI chosen, the button opens the guide's AI step", async () => {
  const p = popup();
  await tick(p.w);
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  assert.match(p.text("openai"), /Choose your AI chat/);
  p.w.document.getElementById("openai").click();
  assert.ok(p.channel.some((c) => c[0] === "tabs.create" && /setup\/index\.html#ai$/.test(c[1].url)));
});

test("New here? shows until the guide was seen; How to use always opens it", async () => {
  const fresh = popup();
  await tick(fresh.w);
  assert.equal(fresh.w.document.getElementById("newhere").style.display, "block");
  fresh.w.document.getElementById("help").dispatchEvent(new fresh.w.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.ok(fresh.channel.some((c) => c[0] === "tabs.create" && /setup\/index\.html#done$/.test(c[1].url)));
  const seen = popup({ local: { onboarded: true } });
  await tick(seen.w);
  assert.notEqual(seen.w.document.getElementById("newhere").style.display, "block");
});

test("a course captured by an older version says so and points to Re-crawl", async () => {
  const old = popup({ version: "0.9.6", crawl: { ...CRAWL, extVersion: "0.9.3" } });
  await tick(old.w);
  assert.equal(old.text("heroTitle"), "Course ready");
  assert.match(old.text("heroSub"), /by itself when you open the course page/);
  const same = popup({ version: "0.9.6", crawl: { ...CRAWL, extVersion: "0.9.6" }, local: { "tx:1": { text: "Said." } } });
  await tick(same.w);
  assert.equal(same.text("heroTitle"), "Course ready");
});

test("a course file carries only its own course notes and name, not every course opened", async () => {
  const profile = { courses: "networking-fall-27, computing-research-project-4-0-fall-27", courseNames: { "networking-fall-27": "Networking-Fall/27", "computing-research-project-4-0-fall-27": "Computing Research Project-4-0-Fall/27" } };
  const p = popup({ profile, crawl: { ...CRAWL, courseTitle: "Computing Research Project-4-0-Fall/27" } });
  await tick(p.w);
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  const md = p.channel.find((c) => c[0] === "clip")[1];
  assert.doesNotMatch(md, /courses\/networking/);
  assert.match(md, /courses\/computing-research-project-4-0-fall-27\.md/); // the stub echoes the pack path asked for
  assert.match(md, /- Courses: Computing Research Project-4-0-Fall\/27$/m);
});

// --- Microsoft Teams ----------------------------------------------------------
const TEAMS_MANIFEST = { host_permissions: ["https://elearning.htu.edu.jo/*", "https://sis.htu.edu.jo/*", "https://teams.microsoft.com/*", "https://teams.cloud.microsoft/*", "https://hatuniversity.sharepoint.com/*"] };
const TEAMS_REPLY = { md: "# Teams: BPS · General\n", team: "BPS", channel: "General", posts: 3, files: 5 };

const TEAMS_SITES = ["https://teams.microsoft.com/*", "https://teams.cloud.microsoft/*", "https://hatuniversity.sharepoint.com/*"];

test("Teams card: with the sites granted (the normal case) Teams is on by itself and there is no button", async () => {
  const p = popup({ url: "about:blank", manifest: TEAMS_MANIFEST, permissions: { granted: true } });
  await tick(p.w);
  assert.equal(p.w.document.getElementById("teamsallow").style.display, "none");
  assert.match(p.text("teamsinfo"), /Teams is on automatically/);
  assert.ok(!p.channel.some((c) => c[0] === "permissions.request" || c[0] === "permissions.remove"));
});

test("Teams card: if the browser has not granted the sites, one button asks for exactly the Teams sites", async () => {
  const p = popup({ url: "about:blank", manifest: TEAMS_MANIFEST, permissions: { granted: false, allow: true } });
  await tick(p.w);
  assert.equal(p.w.document.getElementById("teamsallow").style.display, "");
  assert.equal(p.text("teamsallow"), "Allow Teams access");
  p.w.document.getElementById("teamsallow").click();
  await tick(p.w);
  const asked = p.channel.find((c) => c[0] === "permissions.request");
  assert.deepEqual(JSON.parse(JSON.stringify(asked[1])), TEAMS_SITES, "never the HTU sites, never anything else");
  assert.match(p.text("s"), /Teams is on/);
  assert.equal(p.w.document.getElementById("teamsallow").style.display, "none");
});

test("Teams card: refusing changes nothing", async () => {
  const p = popup({ url: "about:blank", manifest: TEAMS_MANIFEST, permissions: { granted: false, allow: false } });
  await tick(p.w);
  p.w.document.getElementById("teamsallow").click();
  await tick(p.w);
  assert.match(p.text("s"), /Teams was not allowed/);
  assert.equal(p.text("teamsallow"), "Allow Teams access");
});

test("on a Teams channel the big button copies the channel; Save downloads it", async () => {
  const p = popup({ url: "https://teams.microsoft.com/v2/", manifest: TEAMS_MANIFEST, permissions: { granted: true }, tabReply: TEAMS_REPLY });
  await tick(p.w);
  assert.equal(p.text("go"), "Copy Teams channel for AI");
  p.w.document.getElementById("go").click();
  await tick(p.w);
  assert.ok(p.channel.some((c) => c[0] === "tab" && c[1].action === "teamsMarkdown"));
  assert.ok(p.channel.some((c) => c[0] === "clip" && /# Teams: BPS/.test(c[1])));
  assert.match(p.text("s"), /3 posts and 5 files/);
  p.w.document.getElementById("save").click();
  await tick(p.w);
  assert.deepEqual(p.download, ["bps-general-teams.md"]);
});

test("Teams copy starts with the HTU/Pearson context and the student profile, like every other copy", async () => {
  const md = "---\ntype: teams-channel\nteam: \"BPS\"\n---\n\n# Teams: BPS · General\n";
  const p = popup({ url: "https://teams.microsoft.com/v2/", manifest: TEAMS_MANIFEST, permissions: { granted: true }, tabReply: Object.assign({}, TEAMS_REPLY, { md }), profile: { major: "CS", courses: "bps" } });
  await tick(p.w);
  p.w.document.getElementById("go").click();
  await tick(p.w);
  const out = p.channel.find((c) => c[0] === "clip")[1];
  assert.match(out, /^---\ntype: teams-channel/);
  assert.ok(out.indexOf("<!-- CONTEXT PACK -->") > out.indexOf("---\n\n"), "pack comes after the front-matter");
  assert.match(out, /PACK:packs\/htu-core\.md/);
  assert.match(out, /PACK:packs\/pearson-criteria\.md/);
  assert.match(out, /## Student profile\n- Major: CS/);
  assert.ok(out.indexOf("## Student profile") < out.indexOf("# Teams: BPS"), "context first, then the Teams content");

  const q = popup({ url: "https://teams.microsoft.com/v2/", manifest: TEAMS_MANIFEST, permissions: { granted: true }, tabReply: Object.assign({}, TEAMS_REPLY, { md }) });
  await tick(q.w);
  q.w.document.getElementById("pack").checked = false;
  q.w.document.getElementById("go").click();
  await tick(q.w);
  assert.equal(q.channel.find((c) => c[0] === "clip")[1], md, "unticked: exactly the capture");
});

test("Teams tab opened before Teams was on: the reader is added once, then it copies", async () => {
  let calls = 0;
  const p = popup({
    url: "https://teams.microsoft.com/v2/", manifest: TEAMS_MANIFEST, permissions: { granted: true },
    tabSendMessage: (msg) => (msg.action === "teamsStatus" ? Promise.reject(new Error("no receiver")) : ++calls === 1 ? Promise.reject(new Error("no receiver")) : Promise.resolve(TEAMS_REPLY)),
  });
  await tick(p.w);
  p.w.document.getElementById("go").click();
  await new Promise((r) => p.w.setTimeout(r, 700));
  const inj = p.channel.find((c) => c[0] === "executeScript");
  assert.ok(inj, "reader injected");
  assert.equal(inj[1].target.allFrames, true);
  assert.ok(p.channel.some((c) => c[0] === "clip" && /# Teams: BPS/.test(c[1])));
});

// --- Teams capture progress (same behaviour as the course card) ----------------
const TEAMS_STATE = (extra) => Object.assign({ team: "BPS", channel: "General", status: "running", percent: 42, detail: "Channel history: 31 posts so far", posts: 31, files: 0, updatedAt: new Date().toISOString() }, extra);
function teamsPopup(state, extra) {
  const sent = [];
  const p = popup(Object.assign({
    url: "https://teams.cloud.microsoft/v2/", manifest: TEAMS_MANIFEST, permissions: { granted: true },
    tabSendMessage: (msg) => { sent.push(msg.action); return Promise.resolve(msg.action === "teamsStatus" ? { ok: true, key: "teamcrawl:bps|general", team: "BPS", channel: "General", state } : msg.action === "teamsMarkdown" ? TEAMS_REPLY : { ok: true }); },
  }, extra || {}));
  p.sent = sent;
  return p;
}
const hero = (p) => ({ title: p.text("heroTitle"), sub: p.text("heroSub"), go: p.text("go"), disabled: p.w.document.getElementById("go").disabled, fill: p.w.document.getElementById("heroFill").style.width });

test("Teams capture running: percent, detail, bar and a Stop button, like a course", async () => {
  const p = teamsPopup(TEAMS_STATE());
  await tick(p.w);
  const h = hero(p);
  assert.equal(h.title, "Capturing team… 42%");
  assert.match(h.sub, /^Channel history: 31 posts so far\. You can close this popup/);
  assert.equal(h.go, "Capturing… 42%");
  assert.equal(h.disabled, true);
  assert.equal(h.fill, "42%");
  assert.equal(p.w.document.getElementById("teamsstop").style.display, "");
  assert.equal(p.w.document.getElementById("teamsrun").style.display, "none");
  assert.match(p.text("teamsbar"), /^42% · Channel history/);
  p.w.document.getElementById("teamsstop").click();
  await tick(p.w);
  assert.ok(p.sent.includes("teamsCancel"));
});

test("Teams capture: live updates move the bar; finishing offers copy and a re-capture", async () => {
  const p = teamsPopup(TEAMS_STATE());
  await tick(p.w);
  p.storageListeners.forEach((fn) => fn({ "teamcrawl:bps|general": { newValue: TEAMS_STATE({ percent: 73, detail: "File 4 of 6, about 10 sec left" }) } }, "local"));
  assert.equal(p.text("heroTitle"), "Capturing team… 73%");
  assert.equal(p.w.document.getElementById("heroFill").style.width, "73%");
  p.storageListeners.forEach((fn) => fn({ "teamcrawl:bps|general": { newValue: TEAMS_STATE({ status: "done", percent: 100, posts: 31, files: 6, filesNote: "" }) } }, "local"));
  const h = hero(p);
  assert.equal(h.title, "Team ready");
  assert.equal(h.sub, "31 posts · 6 files");
  assert.equal(h.go, "Copy Teams channel for AI");
  assert.equal(h.disabled, false);
  assert.equal(p.text("teamsrun"), "Capture again");
  assert.equal(p.w.document.getElementById("teamsstop").style.display, "none");
});

test("Teams capture interrupted (tab closed): Continue capture restarts it", async () => {
  const p = teamsPopup(TEAMS_STATE({ updatedAt: new Date(Date.now() - 10 * 60000).toISOString() }));
  await tick(p.w);
  const h = hero(p);
  assert.equal(h.title, "Capture was interrupted");
  assert.equal(h.go, "Continue capture");
  assert.equal(p.text("teamsrun"), "Continue capture");
  p.w.document.getElementById("go").click();
  await tick(p.w);
  assert.ok(p.sent.includes("teamsStart"));
});

test("Teams capture stopped or failed: says so, keeps what was read, offers Try again", async () => {
  const stopped = teamsPopup(TEAMS_STATE({ status: "cancelled", percent: 55, posts: 20, files: 3 }));
  await tick(stopped.w);
  assert.equal(stopped.text("heroTitle"), "Team partly captured");
  assert.equal(stopped.text("heroSub"), "20 posts · 3 files");
  assert.equal(stopped.text("teamsrun"), "Continue capture");
  assert.match(stopped.text("teamsbar"), /^Stopped\. 20 posts, 3 files so far/);

  const failed = teamsPopup(TEAMS_STATE({ status: "error", error: "Failed to fetch" }));
  await tick(failed.w);
  assert.equal(failed.text("heroTitle"), "Capture stopped");
  assert.equal(failed.text("go"), "Try again");
});

test("Teams: no capture yet explains it starts by itself, and the old copy button still works", async () => {
  const p = teamsPopup(null);
  await tick(p.w);
  assert.match(p.text("heroSub"), /starts the capture by itself/);
  assert.equal(p.text("go"), "Copy Teams channel for AI");
  assert.equal(p.text("teamsrun"), "Capture this team");
  p.w.document.getElementById("go").click();
  await tick(p.w);
  assert.ok(p.sent.includes("teamsMarkdown"));
});

test("several chosen AIs each get their own button after copying", async () => {
  const p = popup({ profile: { ais: ["chatgpt", "claude", "gemini"] } });
  await tick(p.w);
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  const buttons = [...p.w.document.querySelectorAll("#next button")];
  assert.deepEqual(buttons.map((b) => b.textContent), ["Open ChatGPT", "Open Claude", "Open Gemini"]);
  buttons[2].click();
  assert.ok(p.channel.some((c) => c[0] === "tabs.create" && /gemini/.test(c[1].url)));
  p.w.document.getElementById("msgclose").click();
  assert.equal(p.text("s"), "");
  assert.equal(p.w.document.getElementById("next").style.display, "none");
});

test("the banner and colour follow the site you are on", async () => {
  const sites = [["https://elearning.htu.edu.jo/my/", "elearning", "You are on eLearning"], ["https://sis.htu.edu.jo/schedule.aspx", "portal", "You are on Portal"],
    ["https://teams.microsoft.com/v2/", "teams", "You are on Teams"], ["https://example.com/", "other", "Open one of your HTU sites"]];
  for (const [url, cls, title] of sites) {
    const p = popup({ url, crawl: null });
    await tick(p.w);
    assert.equal(p.w.document.body.className, cls);
    assert.equal(p.text("whereTitle"), title);
    assert.equal(p.w.document.getElementById("doors").style.display, cls === "other" ? "" : "none");
  }
});

test("a progress-only storage change moves the bar", async () => {
  const p = popup({ crawl: { ...CRAWL, status: "running", done: 1, total: 4, current: "One", updatedAt: new Date().toISOString() } });
  await tick(p.w);
  assert.equal(p.text("pct"), "25%");
  p.storageListeners.forEach((fn) => fn({ "crawlprog:8356": { newValue: { done: 3, total: 4, current: "Three", updatedAt: new Date().toISOString() } } }, "local"));
  assert.equal(p.text("pct"), "75%");
  assert.equal(p.text("progtxt"), "3/4 — Three");
});

test("a video reader that refused this copy never ends in Course ready", async () => {
  const p = popup({ crawl: { ...CRAWL, transcribeError: "Access to the specified native messaging host is forbidden." } });
  await tick(p.w);
  assert.equal(p.text("heroTitle"), "Pages ready, some words missing");
  assert.match(p.text("heroSub"), /the words of 1 video\..*different copy of CourseLens/);
  assert.equal(p.text("heroHint"), "Set up the video reader");
});

test("before the first step the popup says the video reader is starting", async () => {
  const p = popup({ crawl: { ...CRAWL, status: "transcribing", updatedAt: new Date().toISOString(), tr: { done: 0, total: 1, video: { done: 0, total: 1, got: 0, pct: 0 } } } });
  await tick(p.w);
  assert.match(p.text("heroSub"), /Starting the video reader/);
  assert.equal(p.w.document.getElementById("go").disabled, true);
});

test("a slow download says why and lets the student copy what is ready", async () => {
  const tr = { done: 40, total: 96, stage: "download", since: Date.now() - 5 * 60 * 1000, video: { done: 40, total: 96, got: 40, pct: 41 } };
  const p = popup({ crawl: { ...CRAWL, status: "transcribing", updatedAt: new Date().toISOString(), tr } });
  await tick(p.w);
  assert.match(p.text("heroSub"), /^Got 40 of 96 videos\. .*good internet connection/);
  assert.equal(p.text("go"), "Copy what's ready");
  assert.equal(p.w.document.getElementById("go").disabled, false);
  assert.equal(p.w.document.getElementById("save").style.display, "");
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  const clips = p.channel.filter((c) => c[0] === "clip");
  assert.equal(clips.length, 1);
  assert.match(clips[0][1], /no transcript yet/);
  assert.match(p.text("s"), /Not in it yet: the words of 1 video/);
});

test("a long course is copied whole in one press", async () => {
  const long = { ...CRAWL, pages: [1, 2].map((n) => ({ type: "lecture", title: "Big " + n, source_url: "https://e/" + n, markdown: "word ".repeat(50000), videos: [], attachments: [], deadlines: [] })) };
  const p = popup({ crawl: long });
  await tick(p.w);
  await p.w.document.getElementById("go").onclick();
  await tick(p.w);
  const clips = p.channel.filter((c) => c[0] === "clip");
  assert.equal(clips.length, 1);
  assert.ok(clips[0][1].length > 400000);
  assert.match(clips[0][1], /Big 1[\s\S]*Big 2/);
  assert.doesNotMatch(clips[0][1], /sent in \d+ parts/);
  assert.match(p.text("s"), /Copied the whole course.*Save as a file/);
});

test("a copy installed by hand says when a newer version is out; a store copy does not ask", async () => {
  const latest = { "latest:version": { version: "0.99.0", at: Date.now() } };
  const byHand = popup({ version: "0.16.1", local: latest });
  await tick(byHand.w);
  assert.match(byHand.text("newVersion"), /CourseLens 0\.99\.0 is out\. You have 0\.16\.1/);
  const store = popup({ version: "0.16.1", manifest: { update_url: "https://clients2.google.com/x" }, local: latest });
  await tick(store.w);
  assert.equal(store.text("newVersion"), "");
});

test("unticking a week in the popup saves the choice and shows it, with no error", async () => {
  const at = "https://elearning.htu.edu.jo/mod/page/view.php?id=1";
  const home = { type: "course_home", source_url: "https://elearning.htu.edu.jo/course/view.php?id=8356", videos: [], attachments: [], deadlines: [],
    markdown: "## Week 1\n\n- [Intro](" + at + ")\n\n## Week 2\n\n- [Later](" + at + "0)" };
  const p = popup({ crawl: { ...CRAWL, pages: [home, ...CRAWL.pages] } });
  await tick(p.w);
  const sent = [];
  const orig = p.w.chrome.runtime.sendMessage;
  p.w.chrome.runtime.sendMessage = async (m) => { sent.push(m); return orig(m); };
  const box = p.w.document.querySelectorAll("#weekList input")[1];
  box.click();
  await tick(p.w);
  assert.deepEqual(Array.from(sent.find((m) => m.action === "crawlWeeks").skip), ["Week 2"]);
  assert.equal(p.text("weeksTitle"), "Weeks: 1 of 2 chosen");
  p.w.document.getElementById("go").onclick();
  await tick(p.w);
  assert.match(p.text("s"), /Copied 1 of 2 weeks/);
  assert.doesNotMatch(p.text("s"), /error/i);
});

test("a student of another university sees nothing of HTU's", async () => {
  const sites = [{ origin: "https://elearning.zu.edu.jo", name: "zu.edu.jo" }];
  for (const url of ["https://example.com/", "https://teams.microsoft.com/"]) {
    const p = popup({ url, local: { sites } });
    await tick(p.w);
    const d = p.w.document;
    assert.match(d.body.className, /\bnohtu\b/);
    assert.equal(p.text("heroTitle"), "Open your eLearning");
    assert.doesNotMatch([p.text("heroTitle"), p.text("heroSub"), p.text("whereTitle"), p.text("go")].join(" "), /HTU|Teams|Portal/);
    assert.equal(p.w.getComputedStyle(d.getElementById("openPortal")).display, "none");
  }
  const htu = popup({ url: "https://example.com/" });
  await tick(htu.w);
  assert.doesNotMatch(htu.w.document.body.className, /nohtu/);
});

test("another university's eLearning is recognised by its address and added in one press", async () => {
  const p = popup({ url: "https://elearning.zu.edu.jo/my/", permissions: { granted: true, allow: true } });
  p.w.chrome.storage.local.set = async () => {};
  await tick(p.w);
  assert.equal(p.text("heroTitle"), "Your university: zu.edu.jo");
  assert.match(p.w.document.body.className, /\bnohtu\b/);
  p.w.document.getElementById("go").onclick();
  await tick(p.w);
  assert.deepEqual(Array.from(p.channel.find((c) => c[0] === "permissions.request")[1]), ["https://elearning.zu.edu.jo/*"]);
  assert.ok(p.channel.some((c) => c[0] === "tabs.reload"));
});

test("a short university name becomes its eLearning address", () => {
  const Site = require("../extension/lib/site.js");
  assert.equal(Site.fromShortName("ZU"), "https://elearning.zu.edu.jo");
  assert.equal(Site.fromShortName("moodle.abc.edu"), "moodle.abc.edu");
  assert.equal(Site.detectUni("https://elearning.htu.edu.jo/my/"), "");
  assert.equal(Site.detectUni("https://elearning.zu.edu.jo/my/"), "https://elearning.zu.edu.jo");
});

test("an HTU course copy carries the HTU rules, though the saved crawl has no course address", async () => {
  const home = { type: "course_home", source_url: "https://elearning.htu.edu.jo/course/view.php?id=8356", markdown: "Hi.", videos: [], attachments: [], deadlines: [] };
  const p = popup({ crawl: { ...CRAWL, pages: [home, ...CRAWL.pages] } });
  await tick(p.w);
  p.w.document.getElementById("go").click();
  await tick(p.w);
  const out = p.channel.find((c) => c[0] === "clip")[1];
  assert.match(out, /PACK:packs\/htu-core\.md/);
  assert.match(out, /PACK:packs\/pearson-criteria\.md/);
  assert.doesNotMatch(out, /generic-core/);
});

test("a video that failed is named with its reason and what to do", async () => {
  const p = popup({ local: { "txerr:1": { name: "Key Concepts", title: "The video is private", fix: "Ask your lecturer." } } });
  await tick(p.w);
  await tick(p.w);
  assert.equal(p.w.document.getElementById("videoErrors").style.display, "");
  assert.equal(p.text("videoErrors"), "Key Concepts: The video is private. Ask your lecturer.");
});

test("The star button opens the repository on GitHub", async () => {
  const p = popup();
  await tick(p.w);
  p.w.document.getElementById("star").onclick();
  const opened = p.channel.filter((c) => c[0] === "tabs.create").map((c) => c[1].url);
  assert.deepEqual(opened, ["https://github.com/Omarmubx7/courselens"]);
});

test("The payment choices stay folded under the coffee button, then PayPal opens in a new tab", async () => {
  const p = popup();
  await tick(p.w);
  const note = p.w.document.getElementById("supportNote");
  assert.equal(note.hidden, true);
  p.w.document.getElementById("support").onclick({ preventDefault() {} });
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /CliQ[\s\S]*Arab Bank, Jordan[\s\S]*Mubx/);
  p.w.document.getElementById("paypal").onclick({ preventDefault() {} });
  const opened = p.channel.filter((c) => c[0] === "tabs.create").map((c) => c[1].url);
  assert.deepEqual(opened, ["https://www.paypal.com/ncp/payment/PYM5UH4KYAL6N"]);
});

const webPopup = (url, reply) => {
  const p = popup({ url });
  p.w.chrome.scripting.executeScript = async (inj) => (inj.func ? [{ result: { title: "A page", url, markdown: "Body text." } }] : []);
  const send = p.w.chrome.runtime.sendMessage;
  p.w.chrome.runtime.sendMessage = async (msg) => (msg.action === "webVideo" ? reply : send(msg));
  return p;
};
const clip = (p) => p.channel.filter((c) => c[0] === "clip").map((c) => c[1]).pop();

test("any website offers Copy this page; a course page does not need it", async () => {
  const p = webPopup("https://example.com/a");
  await tick(p.w);
  const b = p.w.document.getElementById("webcopy");
  assert.equal(b.style.display, "");
  await b.onclick();
  await tick(p.w);
  assert.equal(clip(p), "# A page\n\nSource: https://example.com/a\n\nBody text.\n");
  const course = popup();
  await tick(course.w);
  assert.equal(course.w.document.getElementById("webcopy").style.display, "none");
  const inner = popup({ url: "chrome://extensions" });
  await tick(inner.w);
  assert.equal(inner.w.document.getElementById("webcopy").style.display, "none");
});

test("on YouTube the copy carries what is said, or says it is still being made", async () => {
  const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const done = webPopup(url, { state: "done", text: "Hello class." });
  await tick(done.w);
  await done.w.document.getElementById("webcopy").onclick();
  await tick(done.w);
  assert.match(clip(done), /## What is said in the video\n\nHello class\./);
  const wait = webPopup(url, { state: "working" });
  await tick(wait.w);
  await wait.w.document.getElementById("webcopy").onclick();
  await tick(wait.w);
  assert.match(clip(wait), /Body text\./);
  assert.match(wait.text("s"), /press Copy this page again/);
});

test("failed videos with the same problem share one card, with steps and a Try again button", async () => {
  const bad = (name) => ({ name, title: "The video is private", fix: "Ask your lecturer.", steps: ["Ask your lecturer to open it.", "Press Try again."], action: "retry" });
  const p = popup({ local: { "txerr:1": bad("Key Concepts") } });
  await tick(p.w);
  await tick(p.w);
  const list = p.w.document.getElementById("videoErrors");
  assert.equal(list.querySelectorAll("ol li").length, 2);
  const button = list.querySelector("button");
  assert.equal(button.textContent, "Try again");
  const sent = [];
  const send = p.w.chrome.runtime.sendMessage;
  p.w.chrome.runtime.sendMessage = async (msg) => { sent.push(msg.action); return send(msg); };
  await button.onclick();
  assert.ok(sent.includes("transcribeStart"));
});
