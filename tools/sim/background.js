// Does a course opened in a background tab ever get read? Loads the real content
// scripts on the sample course page with the tab hidden, then shows the tab.
//   node tools/sim/background.js
const { load, CFG } = require("../../tests/helpers");

async function open(startHidden) {
  const { w } = load("https://elearning.htu.edu.jo/course/view.php?id=8356", "course_home.html", [
    "extension/lib/office.js", "extension/lib/progress.js", "extension/lib/pagebar.js", "extension/lib/auto-rule.js", "extension/content/crawl.js",
  ]);
  let state = startHidden ? "hidden" : "visible";
  Object.defineProperty(w.document, "visibilityState", { configurable: true, get: () => state });
  let started = 0;
  w.CourseLens.loadConfig = async () => CFG;
  w.fetch = async () => { throw new Error("offline"); };
  w.chrome = {
    runtime: {
      id: "sim",
      getURL: (p) => "chrome-extension://sim/" + p,
      getManifest: () => ({ version: "0.0.0" }),
      sendMessage: async (m) => { if (m.action === "crawlReset") started++; return m.action === "crawlGet" ? null : {}; },
    },
    storage: { sync: { get: async () => ({}), set: async () => {} }, local: { get: async () => ({}) } },
  };
  const attempt = () => w.CourseLens.autoStart().catch((e) => console.log("autoStart error:", e.message));
  attempt(); // what the script does 500 ms after load
  await new Promise((r) => setTimeout(r, 300));
  state = "visible";
  w.document.dispatchEvent(new w.Event("visibilitychange"));
  await new Promise((r) => setTimeout(r, 1500));
  w.close();
  return started;
}

// Two course tabs opened in the background and shown one after the other.
async function twoCourses() {
  const store = {};
  let running = 0;
  let overlap = false;
  const tabs = ["8356", "8357"].map((id) => {
    const { w } = load("https://elearning.htu.edu.jo/course/view.php?id=" + id, "course_home.html", [
      "extension/lib/office.js", "extension/lib/progress.js", "extension/lib/pagebar.js", "extension/lib/auto-rule.js", "extension/content/crawl.js",
    ]);
    w.CourseLens.loadConfig = async () => Object.assign({}, CFG, { auto: Object.assign({}, CFG.auto, { busy_retry_ms: 50 }) });
    w.fetch = () => new Promise((r, reject) => setTimeout(() => reject(new Error("slow site")), 500));
    w.chrome = {
      runtime: {
        id: "sim", getURL: (p) => "chrome-extension://sim/" + p, getManifest: () => ({ version: "0.0.0" }),
        sendMessage: async (m) => {
          const key = "crawl:" + m.courseId;
          if (m.action === "crawlGet") return store[key] || null;
          if (m.action === "crawlReset") { if (running++) overlap = true; store[key] = { status: "running", updatedAt: new Date().toISOString() }; }
          if (m.action === "crawlError") { running--; store[key] = { status: "error", updatedAt: new Date().toISOString() }; }
          return {};
        },
      },
      storage: { sync: { get: async () => ({}), set: async () => {} }, local: { get: async () => Object.assign({}, store) } },
    };
    return w;
  });
  tabs.forEach((w, i) => setTimeout(() => w.CourseLens.autoStart().catch(() => {}), i * 100));
  await new Promise((r) => setTimeout(r, 2000));
  const read = Object.keys(store).length;
  tabs.forEach((w) => w.close());
  return { tab: "two courses at once", courseReadStarted: read === 2, overlapped: overlap };
}

(async () => {
  console.table([
    { tab: "opened in front", courseReadStarted: (await open(false)) > 0 },
    { tab: "opened in background, then shown", courseReadStarted: (await open(true)) > 0 },
    await twoCourses(),
  ]);
  process.exit(0);
})();
