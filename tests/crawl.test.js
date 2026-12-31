const test = require("node:test");
const assert = require("node:assert/strict");
const { load, CFG, read } = require("./helpers");

const BASE = "https://elearning.htu.edu.jo";
const HOME = BASE + "/course/view.php?id=8356";

// Builds a crawl harness on top of the real samples; only fetch/postJson are stubbed.
function harness() {
  const { w } = load(BASE + "/my/", "course_home.html", ["extension/lib/office.js", "extension/lib/progress.js", "extension/lib/pagebar.js", "extension/lib/auto-rule.js", "extension/content/crawl.js"]);
  const pages = [];
  const progress = [];
  return { w, pages, progress };
}

function sampleFetcher(w) {
  const routes = {
    [HOME]: () => ({ contentType: "text/html", url: HOME, html: read("samples/course_home.html") }),
    [BASE + "/mod/page/view.php?id=166948"]: () => ({ contentType: "text/html", url: BASE + "/mod/page/view.php?id=166948", html: read("samples/lecture.html") }),
    [BASE + "/mod/forum/view.php?id=166850"]: () => ({ contentType: "text/html", url: BASE + "/mod/forum/view.php?id=166850", html: read("samples/forum.html") }),
    [BASE + "/mod/resource/view.php?id=42"]: () => ({
      contentType: "application/pdf",
      url: BASE + "/pluginfile.php/9/mod_resource/content/1/Brief.pdf",
      html: "",
    }),
  };
  return async (url) => {
    if (routes[url]) return routes[url]();
    throw new Error("network down");
  };
}

const CMS = {
  cm: [
    { name: "Key Concepts in Networking", url: BASE + "/mod/page/view.php?id=166948", module: "page" },
    { name: "Announcements", url: BASE + "/mod/forum/view.php?id=166850", module: "forum" },
    { name: "Assignment Brief", url: BASE + "/mod/resource/view.php?id=42", module: "resource" },
    { name: "Broken page", url: BASE + "/mod/page/view.php?id=999", module: "page" },
    { name: "Ignored label", url: BASE + "/mod/label/view.php?id=1", module: "label" },
    { name: "No url", module: "page" },
  ],
};

function run(h, overrides) {
  return h.w.CourseLens.crawlCourse(Object.assign({
    cfg: CFG,
    htmlToMd: h.w.htmlToMd,
    courseId: "8356",
    fetchDoc: sampleFetcher(h.w),
    postJson: async () => CMS,
    extractFrom: h.w.CourseLens.extractFrom,
    delay: 0,
    onPage: async (page) => h.pages.push(page),
    onProgress: (done, total, current) => h.progress.push([done, total, current]),
  }, overrides || {}));
}

test("PDF resources get inline text when extraction succeeds", async () => {
  const h = harness();
  await run(h, {
    fetchDoc: async (url) => {
      if (url.includes("resource/view.php")) {
        return {
          contentType: "application/pdf",
          url: "https://elearning.htu.edu.jo/pluginfile.php/9/mod_resource/content/1/Brief.pdf",
          bytes: new Uint8Array([1, 2, 3]).buffer,
          status: 200,
        };
      }
      return sampleFetcher(h.w)(url);
    },
    extractPdf: async () => ({ markdown: "Tasks: 1. Design  2. Implement", pages: 2, pageCount: 4, truncated: false }),
  });
  const pdf = h.pages.find((p) => p.type === "resource");
  assert.match(pdf.markdown, /PDF text \(2\/4 pages\)/);
  assert.match(pdf.markdown, /Tasks: 1\. Design/);
  assert.match(pdf.attachments[0].url, /pluginfile\.php/);
});

test("PDF extraction failure falls back to a link note instead of aborting the crawl", async () => {
  const h = harness();
  await run(h, {
    fetchDoc: async (url) => {
      if (url.includes("resource/view.php")) {
        return { contentType: "application/pdf", url: "https://elearning.htu.edu.jo/x.pdf", bytes: new Uint8Array([9]).buffer, status: 200 };
      }
      return sampleFetcher(h.w)(url);
    },
    extractPdf: async () => { throw new Error("bad xref"); },
  });
  const pdf = h.pages.find((p) => p.type === "resource");
  assert.match(pdf.markdown, /extraction failed: bad xref/);
  assert.equal(h.pages.length, 5);
});

test("crawl walks the course state, skipping modules not in config", async () => {
  const h = harness();
  const result = await run(h);
  assert.equal(result.cancelled, false);
  assert.equal(result.total, 5); // home + page + forum + resource + broken page
  assert.equal(result.done, 5);
  const urls = h.pages.map((p) => p.source_url);
  assert.equal(urls[0], HOME);
  assert.ok(!urls.some((u) => u.includes("/mod/label/")));
  assert.ok(!urls.some((u) => u === BASE + "/mod/label/view.php?id=1"));
});

test("crawl extracts pages, resources and failures without aborting", async () => {
  const h = harness();
  await run(h);
  const byUrl = Object.fromEntries(h.pages.map((p) => [p.source_url, p]));

  assert.equal(byUrl[HOME].type, "course_home");
  assert.equal(byUrl[BASE + "/mod/page/view.php?id=166948"].type, "lecture");
  assert.equal(byUrl[BASE + "/mod/page/view.php?id=166948"].videos.length, 1);

  const pdf = h.pages.find((p) => p.type === "resource");
  assert.equal(pdf.type, "resource");
  assert.match(pdf.attachments[0].url, /pluginfile\.php/);

  const broken = byUrl[BASE + "/mod/page/view.php?id=999"];
  assert.equal(broken.type, "other");
  assert.match(broken.markdown, /Could not fetch/);
  assert.match(broken.markdown, /network down/);
});

test("crawl reports progress and finishes with done === total", async () => {
  const h = harness();
  await run(h);
  assert.equal(h.progress.length, 5);
  assert.deepEqual(h.progress[0].slice(0, 2), [1, 5]);
  assert.deepEqual(h.progress[h.progress.length - 1].slice(0, 2), [5, 5]);
});

test("crawl stops when cancelled", async () => {
  const h = harness();
  let seen = 0;
  const result = await run(h, { shouldStop: () => seen >= 2, onPage: async (p) => { h.pages.push(p); seen++; } });
  assert.equal(result.cancelled, true);
  assert.equal(h.pages.length, 2);
});

test("crawl skips already-stored pages but still counts them", async () => {
  const h = harness();
  const skip = [BASE + "/mod/page/view.php?id=166948"];
  const result = await run(h, { skip });
  assert.equal(result.done, 5);
  assert.ok(!h.pages.some((p) => p.source_url === skip[0]));
});

test("crawl fails clearly when the course page has no sesskey", async () => {
  const h = harness();
  await assert.rejects(
    run(h, { fetchDoc: async (url) => ({ contentType: "text/html", url, html: "<html>login</html>" }) }),
    /sesskey/
  );
});

test("startCrawl stops when the service worker cannot save a page", async () => {
  const h = harness();
  const messages = [];
  h.w.CourseLens.loadConfig = async () => CFG;
  h.w.chrome.runtime.sendMessage = async (msg) => {
    messages.push(msg);
    if (msg.action === "crawlPage") return { error: "QUOTA_BYTES quota exceeded" };
    return { ok: true };
  };
  h.w.fetch = async (url) => {
    if (String(url).includes("/lib/ajax/")) {
      return { ok: true, status: 200, json: async () => [{ data: { cm: [] } }] };
    }
    return {
      ok: true,
      status: 200,
      redirected: false,
      url: HOME,
      headers: { get: () => "text/html" },
      text: async () => read("samples/course_home.html"),
    };
  };

  await assert.rejects(h.w.CourseLens.startCrawl({ courseId: "8356" }), /QUOTA_BYTES/);
  assert.ok(messages.some((m) => m.action === "crawlError" && /QUOTA_BYTES/.test(m.error)));
  assert.ok(!messages.some((m) => m.action === "crawlDone"));
});

test("auto-start only crawls when configured, idle and not recently captured", () => {
  const h = harness();
  const auto = { crawl_on_course_open: true, skip_if_fresh_hours: 24 };
  const now = Date.parse("2026-12-05T12:00:00.000Z");
  assert.equal(h.w.CourseLens.shouldAutoStart(null, auto, now), true);
  assert.equal(h.w.CourseLens.shouldAutoStart(null, { crawl_on_course_open: false }, now), false);
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "running" }, auto, now), false);
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "cancelled", pages: [{}] }, auto, now), false);
  assert.equal(
    h.w.CourseLens.shouldAutoStart({ status: "done", updatedAt: new Date(now - 3600e3).toISOString() }, auto, now),
    false
  );
  assert.equal(
    h.w.CourseLens.shouldAutoStart({ status: "done", updatedAt: new Date(now - 25 * 3600e3).toISOString() }, auto, now),
    true
  );
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "done" }, auto, now), true);
  // A fresh capture made by an older (or unknown) version is captured again after an update.
  const fresh = new Date(now - 3600e3).toISOString();
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "done", updatedAt: fresh, extVersion: "0.9.6" }, auto, now, "0.9.6"), false);
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "done", updatedAt: fresh, extVersion: "0.9.4" }, auto, now, "0.9.6"), true);
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "done", updatedAt: fresh }, auto, now, "0.9.6"), true);
  assert.equal(h.w.CourseLens.shouldAutoStart({ status: "cancelled", updatedAt: fresh }, auto, now, "0.9.6"), false);
});

test("URL activities are fetched with forceview=1 so Moodle shows the link instead of leaving the site", async () => {
  const h = harness();
  const asked = [];
  const urlPage = BASE + "/mod/url/view.php?id=181608";
  await run(h, {
    postJson: async () => ({ cm: [{ name: "Tutorial: Adalo", url: urlPage, module: "url" }] }),
    fetchDoc: async (url) => {
      asked.push(url);
      if (url.startsWith(BASE + "/mod/url/")) {
        return { contentType: "text/html", url, html: "<html><body><div id='region-main'><h2>Tutorial: Adalo</h2><div class='urlworkaround'>Click <a href='https://www.youtube.com/watch?v=abc'>https://www.youtube.com/watch?v=abc</a> to open resource.</div></div></body></html>" };
      }
      return sampleFetcher(h.w)(url);
    },
  });
  assert.ok(asked.includes(urlPage + "&redirect=0&forceview=1"), asked.join(", "));
  const page = h.pages.find((p) => /Adalo/.test(p.title || ""));
  assert.ok(page, "URL activity captured");
  assert.match(page.markdown, /youtube\.com\/watch\?v=abc/);
});

test("files attached to a page are read; the student's own submissions are never opened", async () => {
  const h = harness();
  const asked = [];
  const assign = BASE + "/mod/assign/view.php?id=9";
  const brief = BASE + "/pluginfile.php/1/mod_assign/introattachment/0/Task.docx?forcedownload=1";
  const mine = BASE + "/pluginfile.php/1/assignsubmission_file/submission_files/2/Mine.docx";
  await run(h, {
    postJson: async () => ({ cm: [{ name: "Task", url: assign, module: "assign" }] }),
    extractFile: async (bytes, kind) => ({ markdown: "File text (" + kind + "):\n\nDo the task." }),
    fetchDoc: async (url) => {
      asked.push(url);
      if (url === assign) return { contentType: "text/html", url, html: "<html><body><div id='region-main'><a href='" + brief + "'>Task.docx</a> <a href='" + mine + "'>Mine.docx</a></div></body></html>" };
      if (url === brief) return { contentType: "application/octet-stream", url, bytes: new Uint8Array([1]).buffer };
      return sampleFetcher(h.w)(url);
    },
  });
  const page = h.pages.find((p) => p.source_url === assign);
  assert.deepEqual(JSON.parse(JSON.stringify(page.files)), [{ name: "Task.docx", url: brief, text: "File text (docx):\n\nDo the task." }]);
  assert.ok(!asked.includes(mine), "never fetch the student's submission");
});

test("a capture left 'running' by a closed tab is picked up again", () => {
  const h = harness();
  const auto = { crawl_on_course_open: true, skip_if_fresh_hours: 24 };
  const now = Date.parse("2026-12-05T12:00:00.000Z");
  const at = (ms) => ({ status: "running", updatedAt: new Date(now - ms).toISOString() });
  assert.equal(h.w.CourseLens.shouldAutoStart(at(30e3), auto, now), false);
  assert.equal(h.w.CourseLens.shouldAutoStart(at(10 * 60e3), auto, now), true);
});

test("the course page shows a progress card that ends with Course ready", async () => {
  const h = harness();
  h.w.CourseLens.loadConfig = async () => CFG;
  const seen = [];
  const card = () => h.w.document.getElementById("courselens-progress");
  h.w.chrome.runtime.sendMessage = async (msg) => {
    if (msg.action === "crawlProgress" && card()) seen.push(card().textContent);
    return { ok: true };
  };
  h.w.fetch = async (url) => String(url).includes("/lib/ajax/")
    ? { ok: true, status: 200, json: async () => [{ data: { cm: [] } }] }
    : { ok: true, status: 200, redirected: false, url: HOME, headers: { get: () => "text/html" }, text: async () => read("samples/course_home.html") };
  await h.w.CourseLens.startCrawl({ courseId: "8356" });
  assert.match(seen[0], /CourseLens is reading.*100%.*Page 1 of 1, almost done/);
  assert.match(card().textContent, /Course ready.*Click the CourseLens icon/);
});

test("the card on the course page follows a progress-only storage change", async () => {
  const h = harness();
  let changed;
  h.w.setInterval = () => 0;
  h.w.chrome.storage = Object.assign({}, h.w.chrome.storage, { onChanged: { addListener: (fn) => { changed = fn; } } });
  h.w.eval(read("extension/content/crawl.js")); // registers its listener on this stub
  h.w.CourseLens.loadConfig = async () => CFG;
  const tr = (done) => ({ video: { done, total: 4, pct: done * 25, current: "Lecture " + done } });
  h.w.chrome.runtime.sendMessage = async (msg) =>
    msg.action === "crawlDone" ? { courseId: "8356", status: "transcribing", tr: tr(1) } : { ok: true };
  h.w.fetch = async (url) => String(url).includes("/lib/ajax/")
    ? { ok: true, status: 200, json: async () => [{ data: { cm: [] } }] }
    : { ok: true, status: 200, redirected: false, url: HOME, headers: { get: () => "text/html" }, text: async () => read("samples/course_home.html") };
  await h.w.CourseLens.startCrawl({ courseId: "8356" });
  const card = () => h.w.document.getElementById("courselens-progress").textContent;
  assert.match(card(), /1 of 4 · Lecture 1/);
  changed({ "crawlprog:8356": { newValue: { tr: tr(3) } } }, "local");
  assert.match(card(), /3 of 4 · Lecture 3/);
});

test("a transcript pass started from the popup gets a card on the course page", () => {
  const { w } = load(HOME, "course_home.html", ["extension/lib/progress.js", "extension/lib/pagebar.js", "extension/lib/auto-rule.js"]);
  let changed;
  w.setInterval = () => 0;
  w.chrome = Object.assign({}, w.chrome, { storage: Object.assign({}, w.chrome && w.chrome.storage, { onChanged: { addListener: (fn) => { changed = fn; } } }) });
  w.eval(read("extension/content/crawl.js"));
  const card = () => (w.document.getElementById("courselens-progress") || {}).textContent || "";
  const course = { courseId: "8356", status: "transcribing", tr: { video: { done: 0, total: 2, got: 0, pct: 0, current: "Lecture 1" } } };
  changed({ "crawl:8356": { newValue: course } }, "local");
  assert.match(card(), /0 of 2 · Lecture 1.*Now the videos/);
  changed({ "crawl:8356": { newValue: Object.assign({}, course, { status: "done", transcribeError: "Specified native messaging host not found." }) } }, "local");
  assert.match(card(), /Videos were not read/);
  assert.doesNotMatch(card(), /Course ready/);
});

test("an uploaded .mp4 resource is a video to transcribe, not an unreadable file", async () => {
  const h = harness();
  const MP4 = BASE + "/pluginfile.php/9/mod_resource/content/1/Activities%201-5.mp4";
  await run(h, {
    fetchDoc: async (url) => (url.includes("resource/view.php")
      ? { contentType: "video/mp4", url: MP4, html: "", status: 200 }
      : sampleFetcher(h.w)(url)),
  });
  const res = h.pages.find((p) => p.type === "resource");
  assert.deepEqual(JSON.parse(JSON.stringify(res.videos)), [{ tag: "video", url: MP4 }]);
});

test("Stop during the last activity is reported as stopped, not finished", async () => {
  const h = harness();
  let stop = false;
  const result = await run(h, {
    postJson: async () => ({ cm: [CMS.cm[0]] }),
    onPage: async (page) => { h.pages.push(page); if (h.pages.length === 2) stop = true; },
    shouldStop: () => stop,
  });
  assert.equal(h.pages.length, 2);
  assert.equal(result.cancelled, true);
});
