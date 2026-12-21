// How much the real background/sw.js writes to storage while a course is read
// and transcribed. The browser and the helper are stubbed; times are this
// computer's, so a weak laptop will be slower than what is printed.
//   node tools/sim/storage.js
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { performance } = require("node:perf_hooks");
const profiles = require("./profiles.json");

const EXT = path.join(__dirname, "..", "..", "extension");

// What a write was for, told by what changed.
function cause(key, before, after) {
  if (!key.startsWith("crawl:")) return key.split(":")[0];
  if (!before) return "new page";
  if (!before || (after.pages || []).length !== (before.pages || []).length) return "new page";
  if (after.done !== before.done || after.current !== before.current) return "reading progress";
  if (JSON.stringify(after.tr) !== JSON.stringify(before.tr)) return "video progress";
  const same = JSON.stringify(Object.assign({}, after, { updatedAt: 0 })) === JSON.stringify(Object.assign({}, before, { updatedAt: 0 }));
  return same ? "nothing changed" : "other";
}

function run(profile, pageCount, pageKb, videoCount, record) {
  const store = record ? { "debug:on": "true" } : {}; // key -> JSON string, like a real serializing store
  const stats = { writes: 0, written: 0, read: 0, stages: 0, lanes: 0, by: {} };
  const listeners = [];
  const get = async (keys) => {
    const list = keys == null ? Object.keys(store) : [].concat(keys);
    const out = {};
    for (const k of list) if (k in store) { stats.read += store[k].length; out[k] = JSON.parse(store[k]); }
    return out;
  };
  const chrome = {
    runtime: {
      getURL: (p) => p,
      getManifest: () => ({ version: "0.0.0", content_scripts: [] }),
      onMessage: { addListener: (fn) => listeners.push(fn) },
      onInstalled: { addListener: () => {} },
      connectNative: () => {
        stats.lanes++;
        const on = [];
        return {
          postMessage: (msg) => setImmediate(() => {
            // One video: captions, download, then ten progress steps.
            const emit = (m) => on.forEach((fn) => fn(m));
            const steps = [["captions"], ["download"], ...Array.from({ length: 10 }, (_, i) => ["transcribe", i * 10])];
            steps.forEach(([stage, percent]) => { stats.stages++; emit({ type: "stage", id: msg.id, stage, percent }); });
            emit({ id: msg.id, ok: true, text: "word ".repeat(3000), source: "whisper:sim" });
          }),
          onMessage: { addListener: (fn) => on.push(fn) },
          onDisconnect: { addListener: () => {} },
          disconnect: () => {},
        };
      },
    },
    storage: {
      local: {
        get,
        set: async (obj) => {
          for (const [k, v] of Object.entries(obj)) {
            const s = JSON.stringify(v);
            stats.writes++;
            stats.written += s.length;
            const why = cause(k, store[k] && JSON.parse(store[k]), v);
            stats.by[why] = (stats.by[why] || 0) + s.length;
            store[k] = s;
          }
        },
        remove: async (keys) => [].concat(keys).forEach((k) => delete store[k]),
      },
      sync: { get: async () => ({}), set: async () => {} },
    },
  };
  const sandbox = {
    chrome, console, setTimeout, clearTimeout, URL, btoa, navigator: { hardwareConcurrency: profile.threads },
    HT_AUTO_UPDATE_DISABLED: true,
    fetch: async (p) => {
      const file = path.join(EXT, String(p));
      const ok = fs.existsSync(file);
      return { ok, status: ok ? 200 : 404, text: async () => fs.readFileSync(file, "utf8"), json: async () => JSON.parse(fs.readFileSync(file, "utf8")) };
    },
  };
  const context = vm.createContext(sandbox);
  const load = (rel) => vm.runInContext(fs.readFileSync(path.resolve(EXT, "background", rel), "utf8"), context);
  sandbox.importScripts = (...rels) => rels.forEach(load);
  load("sw.js");
  const send = (msg) => new Promise((resolve) => listeners[0](msg, {}, resolve));
  return { send, store, stats, pageCount, pageKb, videoCount };
}

// Random words in lines of about 3 KB, like the pages of a PDF.
let seed = 7;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
function text(kb) {
  let out = "", len = 0;
  while (out.length < kb * 1024) {
    const w = Array.from({ length: 2 + rnd(8) }, () => String.fromCharCode(97 + rnd(26))).join("");
    out += w;
    len += w.length;
    if (len > 3000) { out += "\n\n"; len = 0; } else out += " ";
  }
  return out;
}

async function scenario(name, pageCount, pageKb, videoCount, record) {
  const sim = run(profiles[name], pageCount, pageKb, videoCount, record);
  const { send, store, stats } = sim;
  const courseId = "1";
  const base = "https://elearning.htu.edu.jo";
  const t0 = performance.now();
  await send({ action: "crawlReset", courseId, courseTitle: "Sim course" });
  for (let i = 0; i < pageCount; i++) {
    const videos = i < videoCount ? [{ url: "https://player.vimeo.com/video/" + (1000 + i), title: "Lecture " + i }] : [];
    await send({ action: "crawlProgress", courseId, done: i, total: pageCount, current: "Page " + i });
    await send({ action: "crawlPage", courseId, page: { type: "lecture", title: "Page " + i, source_url: base + "/mod/page/view.php?id=" + i, markdown: text(pageKb), videos, attachments: [], deadlines: [] } });
  }
  await send({ action: "crawlDone", courseId });
  const key = "crawl:" + courseId;
  let quiet = 0;
  let last = -1;
  const deadline = Date.now() + 480000;
  while (quiet < 10 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
    const busy = JSON.parse(store[key]).status !== "done" || stats.writes !== last;
    quiet = busy ? 0 : quiet + 1;
    last = stats.writes;
  }
  const mb = (n) => +(n / 1048576).toFixed(1);
  return {
    profile: name, recording: !!record, pages: pageCount, videos: videoCount,
    courseMB: mb(store[key].length), writes: stats.writes,
    writtenMB: mb(stats.written), readMB: mb(stats.read),
    helperProcesses: stats.lanes, seconds: +((performance.now() - t0) / 1000).toFixed(1),
    byCauseMB: Object.fromEntries(Object.entries(stats.by).map(([k, n]) => [k, mb(n)])),
    finished: JSON.parse(store[key]).status === "done",
  };
}

(async () => {
  const rows = [];
  for (const [pages, kb, videos] of [[20, 8, 5], [80, 8, 15], [160, 8, 30]]) rows.push(await scenario("mid", pages, kb, videos));
  rows.push(await scenario("mid", 160, 8, 30, true));
  console.table(rows.map((r) => Object.assign({}, r, { byCauseMB: undefined })));
  rows.forEach((r) => console.log(r.pages + " pages", JSON.stringify(r.byCauseMB)));
  process.exit(0);
})();
