// Service worker: stores crawl state per course so it survives popup closes and
// service-worker restarts. Fetching stays in the content script (page session).
const keyFor = (courseId) => "crawl:" + courseId;

function blankCrawl(courseId, courseTitle) {
  const now = new Date().toISOString();
  return {
    courseId: String(courseId),
    courseTitle: courseTitle || "",
    status: "running",
    pages: [],
    done: 0,
    total: 0,
    current: "",
    startedAt: now,
    updatedAt: now,
    error: "",
  };
}

async function readCrawl(courseId) {
  if (!courseId) return null;
  const key = keyFor(courseId);
  const data = await chrome.storage.local.get(key);
  return data[key] || null;
}

async function writeCrawl(crawl) {
  crawl.updatedAt = new Date().toISOString();
  await chrome.storage.local.set({ [keyFor(crawl.courseId)]: crawl });
  return crawl;
}

async function handle(msg) {
  const courseId = msg.courseId ? String(msg.courseId) : "";
  if (msg.action === "crawlGet") return readCrawl(courseId);
  if (msg.action === "crawlClear") {
    if (courseId) await chrome.storage.local.remove(keyFor(courseId));
    return { ok: true };
  }
  if (!courseId) return { error: "courseId missing" };

  let crawl = await readCrawl(courseId);
  switch (msg.action) {
    case "crawlReset": {
      const resume = !!(msg.resume && crawl && (crawl.pages || []).length);
      const next = blankCrawl(courseId, msg.courseTitle || (crawl && crawl.courseTitle) || "");
      if (resume) {
        next.pages = crawl.pages;
        next.done = crawl.done || 0;
        next.total = crawl.total || 0;
      }
      return writeCrawl(next);
    }
    case "crawlPage": {
      if (!crawl) crawl = blankCrawl(courseId);
      const page = msg.page || {};
      const url = page.source_url || "";
      if (!url || !crawl.pages.some((p) => p && p.source_url === url)) crawl.pages.push(page);
      if (page.type === "course_home" && page.title && !crawl.courseTitle) crawl.courseTitle = page.title;
      crawl.status = "running";
      return writeCrawl(crawl);
    }
    case "crawlProgress": {
      if (!crawl) crawl = blankCrawl(courseId);
      crawl.done = msg.done || 0;
      crawl.total = msg.total || 0;
      crawl.current = msg.current || "";
      crawl.status = "running";
      return writeCrawl(crawl);
    }
    case "crawlDone":
    case "crawlCancel":
    case "crawlError": {
      if (!crawl) crawl = blankCrawl(courseId);
      crawl.status = msg.action === "crawlDone" ? "done" : msg.action === "crawlCancel" ? "cancelled" : "error";
      crawl.error = msg.action === "crawlError" ? msg.error || "unknown error" : "";
      crawl.current = "";
      return writeCrawl(crawl);
    }
    default:
      return { error: "unknown action " + msg.action };
  }
}

let chain = Promise.resolve();
function enqueue(msg) {
  const run = chain.then(() => handle(msg));
  chain = run.catch(() => {});
  return run;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.action !== "string" || !msg.action.startsWith("crawl")) return;
  enqueue(msg)
    .then(sendResponse)
    .catch((e) => sendResponse({ error: e && e.message ? e.message : String(e) }));
  return true; // async response
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get("profile", (d) => {
    if (!d.profile) chrome.storage.sync.set({ profile: { major: "", courses: "", language: "English" } });
  });
});
