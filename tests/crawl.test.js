const test = require("node:test");
const assert = require("node:assert/strict");
const { load, CFG, read } = require("./helpers");

const BASE = "https://elearning.htu.edu.jo";
const HOME = BASE + "/course/view.php?id=8356";

// Builds a crawl harness on top of the real samples; only fetch/postJson are stubbed.
function harness() {
  const { w } = load(BASE + "/my/", "course_home.html", ["extension/content/crawl.js"]);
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
  return h.w.HTUBridge.crawlCourse(Object.assign({
    cfg: CFG,
    htmlToMd: h.w.htmlToMd,
    courseId: "8356",
    fetchDoc: sampleFetcher(h.w),
    postJson: async () => CMS,
    extractFrom: h.w.HTUBridge.extractFrom,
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
  h.w.HTUBridge.loadConfig = async () => CFG;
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

  await assert.rejects(h.w.HTUBridge.startCrawl({ courseId: "8356" }), /QUOTA_BYTES/);
  assert.ok(messages.some((m) => m.action === "crawlError" && /QUOTA_BYTES/.test(m.error)));
  assert.ok(!messages.some((m) => m.action === "crawlDone"));
});

test("auto-start only crawls when configured, idle and not recently captured", () => {
  const h = harness();
  const auto = { crawl_on_course_open: true, skip_if_fresh_hours: 24 };
  const now = Date.parse("2026-12-05T12:00:00.000Z");
  assert.equal(h.w.HTUBridge.shouldAutoStart(null, auto, now), true);
  assert.equal(h.w.HTUBridge.shouldAutoStart(null, { crawl_on_course_open: false }, now), false);
  assert.equal(h.w.HTUBridge.shouldAutoStart({ status: "running" }, auto, now), false);
  assert.equal(h.w.HTUBridge.shouldAutoStart({ status: "cancelled", pages: [{}] }, auto, now), false);
  assert.equal(
    h.w.HTUBridge.shouldAutoStart({ status: "done", updatedAt: new Date(now - 3600e3).toISOString() }, auto, now),
    false
  );
  assert.equal(
    h.w.HTUBridge.shouldAutoStart({ status: "done", updatedAt: new Date(now - 25 * 3600e3).toISOString() }, auto, now),
    true
  );
  assert.equal(h.w.HTUBridge.shouldAutoStart({ status: "done" }, auto, now), true);
});
