// Service worker: owns crawl state + the transcript pass.
// Fetching course pages stays in the content script (student's page session);
// transcripts come from a local native host (yt-dlp + Whisper) - no cloud, no keys.
// Chrome runs this as a service worker; Firefox loads the libs first via
// background.scripts (see tools/store/package.js), where importScripts is absent.
if (typeof importScripts === "function") importScripts("../lib/debug.js", "../lib/site.js", "../lib/office.js", "../lib/terms.js", "../lib/bundle.js", "../lib/transcripts.js", "../lib/ocr.js", "../lib/auto-update.js", "../lib/progress.js", "../lib/updates.js", "../lib/errors.js");

const dbg = (event, data) => { if (globalThis.HTDebug) HTDebug.log(event, data); };
if (globalThis.HTDebug) HTDebug.start("background", true);
// A new line like this in the middle of a job means the browser stopped the
// background and started it again.
dbg("background started");

const HOST = "com.htu.bridge.transcriber";
const MCP_HOST = "com.htu.bridge.mcp";
const MCP_PORT = 18765;
const keyFor = (courseId) => "crawl:" + courseId;
const bundleKeyFor = (courseId) => "bundle:" + courseId;
const txKeyFor = (videoId) => "tx:" + videoId;
// Why a video has no words yet. Its own key, so no course save can overwrite it.
const txErrKeyFor = (videoId) => "txerr:" + videoId;
const mcpKey = "mcp:approved";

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
  const progressKey = HTProgress.keyFor(courseId);
  const data = await chrome.storage.local.get([key, progressKey]);
  return HTProgress.merge(data[key], data[progressKey]);
}

// The progress goes in its own record; the pages are written only when something
// else about the course changed.
function writeCrawl(crawl, progressOnly) {
  const { main, progress } = HTProgress.split(crawl);
  const out = { [HTProgress.keyFor(crawl.courseId)]: progress };
  if (!progressOnly) out[keyFor(crawl.courseId)] = main;
  return chrome.storage.local.set(out);
}

// Everything but the pages and the progress, to see whether it changed.
const restOf = (crawl) => JSON.stringify(Object.assign(HTProgress.split(crawl).main, { pages: (crawl.pages || []).length, updatedAt: "" }));

// All writes go through one chain so a background transcription pass and a
// popup message can never overwrite each other mid-save.
let saveChain = Promise.resolve();

async function setBadge(text, title, color) {
  if (!chrome.action) return;
  try {
    await Promise.all([
      chrome.action.setBadgeText({ text }),
      chrome.action.setBadgeBackgroundColor({ color: color || "#ab1d30" }),
      chrome.action.setTitle({ title: title || "CourseLens" }),
    ]);
  } catch (e) {
    // Badge feedback is helpful, never a reason to lose a course update.
  }
}

function badgeFor(crawl) {
  if (!crawl) return { text: "", title: "CourseLens", color: "#ab1d30" };
  if (crawl.status === "running") {
    const done = Math.max(0, Number(crawl.done) || 0);
    const total = Math.max(0, Number(crawl.total) || 0);
    const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
    const detail = total ? done + "/" + total : "starting";
    return {
      text: pct + "%",
      title: "CourseLens: crawling " + detail + (crawl.current ? " — " + crawl.current : ""),
      color: "#ab1d30",
    };
  }
  if (crawl.status === "transcribing") {
    const tr = crawl.tr || {};
    const done = Math.max(0, Number(tr.done) || 0);
    const total = Math.max(0, Number(tr.total) || 0);
    const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
    return {
      text: pct + "%",
      title: "CourseLens: transcribing " + (total ? done + "/" + total : "…"),
      color: "#ab1d30",
    };
  }
  if (crawl.status === "error") {
    return { text: "!", title: "CourseLens: crawl needs attention — open the popup", color: "#8c1527" };
  }
  return { text: "", title: "CourseLens", color: "#ab1d30" };
}

function save(crawl) {
  crawl.updatedAt = new Date().toISOString();
  const run = saveChain.then(async () => {
    await writeCrawl(crawl);
    const badge = badgeFor(crawl);
    await setBadge(badge.text, badge.title, badge.color);
    return crawl;
  });
  saveChain = run.catch(() => {});
  return run;
}

// The transcript pass runs while pages are still being added: it changes only
// its own fields of the latest copy, never writes back an older one.
function patch(courseId, change) {
  const run = saveChain.then(async () => {
    const crawl = await readCrawl(courseId);
    if (!crawl) return null;
    const pages = crawl.pages;
    const rest = restOf(crawl);
    change(crawl);
    // While reading, "updatedAt" says the course tab is alive: leave it to it.
    if (crawl.status !== "running") crawl.updatedAt = new Date().toISOString();
    await writeCrawl(crawl, crawl.pages === pages && restOf(crawl) === rest);
    const badge = badgeFor(crawl);
    await setBadge(badge.text, badge.title, badge.color);
    return crawl;
  });
  saveChain = run.catch(() => {});
  return run;
}

async function clearBadge() {
  await setBadge("", "CourseLens", "#ab1d30");
}

async function readText(path) {
  try {
    const res = await fetch(chrome.runtime.getURL(path));
    return res.ok ? await res.text() : "";
  } catch (e) {
    return "";
  }
}

async function autoConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL("config.json"));
    return res.ok ? (await res.json()).auto || {} : {};
  } catch (e) {
    return {};
  }
}

// Same composition as the popup: base packs + one pack per profile course + profile.
async function packText(courseCode, homeUrl) {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  // HTU's rules and Pearson criteria go only into HTU exports; other universities get the neutral pack.
  const base = await Promise.all(HTSite.packsFor(homeUrl).map(readText));
  // Only the course being exported: other courses' notes would mislead the AI.
  const code = String(courseCode || "").toLowerCase();
  const own = code ? await readText("packs/courses/" + code + ".md") : "";
  return HTBundle.packMarkdown(base.concat(own), Object.assign({}, profile, { courses: code }));
}

function transcriptKeys(videos) {
  return (videos || []).map((v) => txKeyFor(v.id));
}

async function readTranscripts(videos) {
  const keys = transcriptKeys(videos);
  if (!keys.length) return {};
  const found = await chrome.storage.local.get(keys);
  const out = {};
  (videos || []).forEach((v) => {
    const rec = found[txKeyFor(v.id)];
    // Vimeo auto-captions are disabled (they turn Arabic into phonetic English);
    // treat cached vimeo-captions as missing so Whisper re-transcribes them.
    if (rec && rec.text && rec.source !== "vimeo-captions") out[v.id] = rec;
  });
  return out;
}

const ocrKeyFor = (jobId) => "ocr:" + jobId;

async function readOcr(jobs) {
  if (!jobs.length) return {};
  const found = await chrome.storage.local.get(jobs.map((j) => ocrKeyFor(j.id)));
  const out = {};
  jobs.forEach((j) => { const rec = found[ocrKeyFor(j.id)]; if (rec && typeof rec.text === "string") out[j.id] = rec; });
  return out;
}

async function buildBundle(crawl) {
  const began = Date.now();
  const videos = HTTranscripts.collect(crawl.pages);
  const transcripts = await readTranscripts(videos);
  const ocr = await readOcr(HTOcr.collect(crawl.pages));
  const errs = videos.length ? await chrome.storage.local.get(videos.map((v) => txErrKeyFor(v.id))) : {};
  const videoErrors = {};
  videos.forEach((v) => { if (errs[txErrKeyFor(v.id)]) videoErrors[v.id] = errs[txErrKeyFor(v.id)]; });
  const markdown = HTBundle.bundleMarkdown(Object.assign({}, crawl, { videoErrors }), { pack: await packText(HTBundle.courseCode(crawl.courseTitle || ""), HTBundle.homeUrl(crawl)), transcripts, ocr });
  const record = {
    courseId: String(crawl.courseId),
    builtAt: new Date().toISOString(),
    pages: (crawl.pages || []).length,
    transcripts: Object.keys(transcripts).length,
    size: markdown.length,
    markdown,
  };
  await chrome.storage.local.set({ [bundleKeyFor(crawl.courseId)]: record });
  dbg("bundle built", { pages: record.pages, textChars: record.size, ms: Date.now() - began });
  crawl.transcriptCount = record.transcripts;
  crawl.bundle = { builtAt: record.builtAt, size: record.size, transcripts: record.transcripts };
  delete crawl.bundleError;
  return record;
}

// --- Native transcript host ------------------------------------------------
// One long-lived port per lane so each model loads once.
// A helper that reports progress and then says nothing this long is stuck.
const STALL_MS = 15 * 60 * 1000;
const FIRST_MS = 60 * 60 * 1000; // no percent at all: a long download, or stuck
function openSession() {
  let port = null;
  let seq = 0;
  const waiters = new Map();
  const stages = new Map();

  let watchdog = null;
  let percentSeen = false;
  // Before the first percent the limit is generous (older helpers are silent);
  // once percents come, silence for STALL_MS means stuck.
  function kick(percent) {
    if (percent) percentSeen = true;
    if (percentSeen) watch(STALL_MS);
  }
  function watch(ms) {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      watchdog = null;
      const stuck = port;
      port = null;
      try { if (stuck) stuck.disconnect(); } catch (e) { /* already gone */ }
      failAll("stalled: the helper stopped answering");
    }, ms);
  }
  function quiet() {
    clearTimeout(watchdog);
    watchdog = null;
    percentSeen = false;
  }

  function failAll(message) {
    quiet();
    waiters.forEach((w) => w.reject(new Error(message)));
    waiters.clear();
    stages.clear();
  }

  function connect() {
    if (port) return port;
    port = chrome.runtime.connectNative(HOST);
    dbg("helper connect");
    port.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === "stage") {
        kick(typeof msg.percent === "number");
        const cb = stages.get(msg.id);
        if (cb) cb(msg.stage, msg.percent);
        return;
      }
      const waiter = waiters.get(msg.id);
      if (!waiter) return;
      waiters.delete(msg.id);
      stages.delete(msg.id);
      // A late "info" reply must not take the deadline from a pending transcript;
      // until a percent comes, what is still pending gets its own full allowance.
      if (!waiters.size) quiet();
      else if (!percentSeen) watch(FIRST_MS);
      if (msg.ok) waiter.resolve(msg);
      else waiter.reject(new Error(msg.error || "transcription failed"));
    });
    port.onDisconnect.addListener((p) => {
      const err = (p && p.error) || chrome.runtime.lastError; // Firefox: port.error
      port = null;
      dbg("helper disconnect error", { message: (err && err.message) || "no reason given" });
      failAll((err && err.message) || "Native host disconnected");
    });
    return port;
  }

  return {
    request(payload, onStage) {
      let p;
      try {
        p = connect();
      } catch (e) {
        return Promise.reject(e);
      }
      const id = ++seq;
      stages.set(id, onStage || (() => {}));
      return new Promise((resolve, reject) => {
        let settled = false;
        waiters.set(id, { resolve, reject });
        try {
          p.postMessage(Object.assign({ id }, payload));
          if (!watchdog) watch(FIRST_MS);
        } catch (e) {
          waiters.delete(id);
          stages.delete(id);
          reject(e);
        }
      });
    },
    close() {
      if (!port) return;
      try { port.disconnect(); } catch (e) { /* already gone */ }
      port = null;
      failAll("cancelled");
    },
  };
}

const activeSessions = new Set();
function closeSessions() {
  activeSessions.forEach((s) => s.close());
  activeSessions.clear();
}
let transcribingCourse = "";
let transcribeCancelled = false;
let transcriptionQueue = [];
// Lanes with nothing to do yet sleep here while the course is still being read.
let sleepers = [];
let passAgain = false;
const wakeLanes = () => sleepers.splice(0).forEach((resolve) => resolve());

// Process the next queued course's transcription. Only one course transcribes
// at a time; the rest wait in the queue so no course is silently skipped.
async function processTranscriptionQueue() {
  if (transcribingCourse) return;
  const next = transcriptionQueue.shift();
  if (!next) return;
  await transcribeCourse(next);
}

// Queue a course for transcription unless it is already running or queued.
// The running pass is told there may be something new for it.
function queueTranscription(crawl) {
  if (!crawl || !(crawl.pages || []).length) return false;
  const id = String(crawl.courseId);
  // A stopped pass still winding down takes nothing new: queue behind it instead.
  if (transcribingCourse === id && !transcribeCancelled) { passAgain = true; wakeLanes(); return false; }
  if (transcriptionQueue.some((c) => String(c.courseId) === id)) return false;
  transcriptionQueue.push(crawl);
  processTranscriptionQueue();
  return true;
}

// Stop the running pass without touching the course's own state.
function stopPass(courseId) {
  transcriptionQueue = transcriptionQueue.filter((c) => String(c.courseId) !== String(courseId));
  if (transcribingCourse !== String(courseId)) return;
  transcribeCancelled = true;
  closeSessions();
  wakeLanes();
}

// Videos without a transcript plus pictures not yet read (unless the helper
// said it has no picture reader; re-running the setup clears that).
async function missingTranscripts(crawl) {
  const pages = (crawl && HTBundle.chosen(crawl).pages) || [];
  const videos = HTTranscripts.collect(pages);
  const jobs = crawl && crawl.ocrOff ? [] : HTOcr.collect(pages);
  if (!videos.length && !jobs.length) return 0;
  const have = await readTranscripts(videos);
  const read = await readOcr(jobs);
  return videos.filter((v) => !have[v.id]).length + jobs.filter((j) => !read[j.id]).length;
}

const isPassing = (message) => /^stalled|timed? ?out|connection (reset|aborted|refused)|failed to fetch|networkerror|temporary failure|HTTP (Error )?5\d\d/i.test(message || "");

// The helper itself is unusable (not installed, crashed, wrong ID): stop the
// pass. Anything else is about one video, so skip it and keep going.
function isFatalHostError(message) {
  // A message about one video can quote "404: Not Found" or "403: Forbidden".
  if (/^could not download audio|download failed \(HTTP/i.test(message || "")) return false;
  return /native|host (has )?exited|disconnected|not found|forbidden|access.*denied|cancelled/i.test(message || "");
}

// --- Video/audio files uploaded to eLearning ----------------------------------
// The helper has no session, so the background downloads the file (the browser
// attaches the student's own session; no cookie is read) and streams it to the
// helper in pieces. Native messages to the helper are JSON, hence base64.
const MEDIA_CHUNK = 512 * 1024;
const MEDIA_MAX = 2 * 1024 * 1024 * 1024;

function toBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const OCR_MAX = 100 * 1024 * 1024;

async function uploadMedia(session, video, onStage, fetchImpl) {
  if (!HTTranscripts.isFile(video.url)) throw new Error("not an eLearning video file");
  return uploadFile(session, { id: video.id, url: HTTranscripts.mediaPath(video.url), what: "video" }, onStage, fetchImpl, MEDIA_MAX);
}

// Downloads one eLearning file with the student's session and streams it to the helper.
async function uploadFile(session, file, onStage, fetchImpl, max) {
  // Any Moodle site the student allowed; the browser refuses sites it was not given.
  if (!/^https:\/\/[^\/?#]+\/(?:webservice\/)?pluginfile\.php\//.test(file.url) && !/^https:\/\/drive\.usercontent\.google\.com\/download\?/.test(file.url)) throw new Error("not an eLearning file");
  const MAX = max || MEDIA_MAX;
  const tooBig = file.what + " larger than " + Math.round(MAX / 1048576) + " MB";
  const res = await (fetchImpl || fetch)(file.url, { credentials: "include" });
  if (!res.ok) throw new Error(file.what + " download failed (HTTP " + res.status + ")");
  if (/text\/html/i.test(res.headers.get("content-type") || "")) {
    throw new Error("eLearning asked to sign in again; open it, sign in, and capture the course again");
  }
  if (Number(res.headers.get("content-length") || 0) > MAX) throw new Error(tooBig);
  onStage("upload");
  const video = { id: file.id };
  const name = /google\.com/.test(file.url) ? "drive-video.mp4" : file.url.split("/").pop();
  await session.request({ cmd: "file_begin", file: { id: video.id, name } });
  const reader = res.body.getReader();
  const buf = new Uint8Array(MEDIA_CHUNK);
  let fill = 0;
  let total = 0;
  const flush = async () => {
    if (!fill) return;
    await session.request({ cmd: "file_chunk", file: { id: video.id }, data: toBase64(buf.subarray(0, fill)) });
    fill = 0;
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX) { try { reader.cancel(); } catch (e) { /* ignore */ } throw new Error(tooBig); }
    let at = 0;
    while (at < value.length) {
      const n = Math.min(value.length - at, MEDIA_CHUNK - fill);
      buf.set(value.subarray(at, at + n), fill);
      fill += n;
      at += n;
      if (fill === MEDIA_CHUNK) await flush();
    }
  }
  await flush();
  await session.request({ cmd: "file_end", file: { id: video.id } });
}

// Vimeo: the helper fetches it. eLearning files: ask first (the helper may have
// it cached), upload only when it says so.
const DRIVE_ORIGINS = ["https://drive.google.com/*", "https://docs.google.com/*", "https://drive.usercontent.google.com/*"];
const driveAllowed = async () => { try { return !!chrome.permissions && (await chrome.permissions.contains({ origins: DRIVE_ORIGINS })); } catch (e) { return false; } };

// A Drive video shared by link: the helper fetches it. A private one: the browser downloads
// it with the student's own Google sign-in (only if they allowed Drive) and hands the bytes to the helper.
async function transcribeDrive(session, video, ask, onStage, fetchImpl) {
  try { return await ask(); }
  catch (e) {
    const msg = (e && e.message) || "";
    if (!/Google Drive/.test(msg)) throw e;
    if (!(await driveAllowed())) throw new Error(msg + ". If it is private, press 'Allow Google Drive' in the popup, then read the course again.");
    const id = String(video.id).slice(3);
    await uploadFile(session, { id: video.id, url: "https://drive.usercontent.google.com/download?id=" + encodeURIComponent(id) + "&export=download&confirm=t", what: "video" }, onStage, fetchImpl, MEDIA_MAX);
    return session.request({ cmd: "transcript", video: { id: video.id, title: video.title, file: true, drive: false, referer: "" } }, onStage);
  }
}

// Text of a Google Doc / Slides / Sheet the student can open (their own sign-in; only if they allowed Drive).
async function readGoogleDoc(url) {
  const m = /docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([\w-]{10,})/.exec(String(url || ""));
  if (!m) return { ok: false, error: "not a Google Docs link" };
  if (!(await driveAllowed())) return { ok: false, needPermission: true };
  const fmt = m[1] === "spreadsheets" ? "csv" : "txt";
  const res = await fetch("https://docs.google.com/" + m[1] + "/d/" + m[2] + "/export?format=" + fmt, { credentials: "include" });
  const type = res.headers.get("content-type") || "";
  if (!res.ok || /text\/html/i.test(type) || /accounts\.google\.com/.test(res.url)) return { ok: false, error: "not shared with this Google account, or sign-in needed" };
  const text = (await res.text()).replace(/^\uFEFF/, "").trim();
  return { ok: true, kind: m[1], text: text.slice(0, 60000), truncated: text.length > 60000 };
}

async function transcribeOne(session, video, onStage, fetchImpl) {
  const ask = () => session.request({ cmd: "transcript", video: { id: video.id, hash: video.hash, title: video.title, file: !!video.file, drive: !!video.drive, yt: !!video.yt, page: video.page || "", referer: video.referer || "" } }, onStage);
  if (video.drive) return transcribeDrive(session, video, ask, onStage, fetchImpl);
  if (!video.file) return ask();
  try {
    return await ask();
  } catch (e) {
    const msg = (e && e.message) || "";
    if (/need_upload/.test(msg)) {
      await uploadMedia(session, video, onStage, fetchImpl);
      return ask();
    }
    // A helper from before 0.9.32 treats every id as Vimeo.
    if (/could not download audio/.test(msg)) {
      chrome.storage.local.set({ helperOutdated: true });
      throw new Error("this video needs the updated helper: run the helper setup again");
    }
    throw e;
  }
}

// Pictures and scanned PDF pages: same ask-then-upload pattern as videos.
async function ocrOne(session, job, onStage, fetchImpl) {
  const ask = () => session.request({ cmd: "ocr", file: { id: job.id, kind: job.kind, pages: job.pages || [], name: job.name } }, onStage);
  try {
    return await ask();
  } catch (e) {
    if (!/need_upload/.test((e && e.message) || "")) throw e;
    await uploadFile(session, { id: job.id, url: job.url, what: job.kind === "pdf" ? "PDF" : "picture" }, onStage, fetchImpl, OCR_MAX);
    return ask();
  }
}

// The helper can't read pictures (older helper, or OCR not installed): stop
// asking for the rest of this pass; videos are not affected.
const isOcrMissing = (message) => /ocr_missing|unknown command ocr/i.test(message || "");

function stageLabel(stage, percent) {
  const at = percent ? " " + percent + "%" : "";
  if (stage === "ocr") return "reading text in pictures" + at;
  if (stage === "upload") return "sending the file to the helper";
  if (stage === "captions") return "checking captions";
  if (stage === "download") return "downloading audio";
  if (stage === "transcribe") return "transcribing" + at;
  if (stage === "waiting") return "waiting for another job on this computer";
  return "";
}

// How many times a job may be cut off without moving forward before it is
// left alone, so resuming never freezes the computer again and again.
const MAX_TRIES = 3;
const tryKeyFor = (id) => "try:" + id;
async function triesOf(id) {
  const key = tryKeyFor(id);
  return Number((await chrome.storage.local.get(key))[key]) || 0;
}

// Reading pictures beside a video needs both models in memory (about 4 GB), so
// two lanes need the threads and the memory. The helper is asked: the browser's
// own figure stops at 8 GB and Firefox has none. No answer (an older helper)
// means one lane.
const TWO_LANES_GB = 11; // a "12 GB" computer can report a little less
const INFO_MS = 10 * 1000;
function helperRam(session) {
  let timer;
  return Promise.race([
    session.request({ cmd: "info" }).then(async (r) => {
      await noteReader(r.version);
      return Number(r.ramGb) || 0;
    }, () => 0),
    new Promise((resolve) => { timer = setTimeout(resolve, INFO_MS, 0); }),
  ]).finally(() => clearTimeout(timer));
}

// A reader newer than this extension means the extension is the old half; the
// popup says so.
async function noteReader(version) {
  // Only a notice: a failed write must not stop the videos.
  try { await chrome.storage.local.set({ readerVersion: Number(version) || 0, readerNewer: Number(version) > HELPER_REQUIRED }); } catch (e) { console.error("reader notice:", e); }
}

// Videos and pictures of the course as it is now, with what is already read.
async function courseJobs(crawl) {
  // Vimeo only plays when asked from the university's own page, so the helper needs its address.
  const site = HTSite.originOf(HTBundle.homeUrl(crawl));
  const referer = site ? site + "/" : "";
  // Files are fetched with the student's session, so only from the course's own site.
  const home = site || "https://elearning.htu.edu.jo";
  const mine = (x) => HTSite.originOf(x.url) === home;
  const pages = HTBundle.chosen(crawl).pages || [];
  const videos = HTTranscripts.collect(pages).filter((v) => !v.file || mine(v)).map((v) => Object.assign({ referer }, v));
  const jobs = HTOcr.collect(pages).filter(mine).map((j) => Object.assign({ ocr: true }, j));
  return { videos, jobs, have: await readTranscripts(videos), read: await readOcr(jobs) };
}

// What a lane may do now. While the course is still being read only videos
// hosted elsewhere (Vimeo): eLearning itself gets one request at a time, so its
// own video files and pictures wait until reading ends.
function nextJobs(kind, crawl, s, handled) {
  const reading = crawl.status === "running";
  const videos = s.videos.filter((v) => !s.have[v.id] && !handled.has(v.id));
  const quick = videos.filter((v) => !v.file);
  const long = reading ? [] : videos.filter((v) => v.file);
  const pictures = reading || crawl.ocrOff ? [] : s.jobs.filter((j) => !s.read[j.id] && !handled.has(j.id));
  if (kind === "video") return quick.concat(long);
  if (kind === "pictures") return pictures;
  return quick.concat(pictures, long);
}

// One progress line per kind of work, for the popup and the card on the page.
function lineFor(items, got, handled, current) {
  const total = items.length;
  const done = items.filter((x) => got[x.id] || handled.has(x.id)).length;
  const part = current && done < total ? current.percent / 100 : 0;
  const have = items.filter((x) => got[x.id]).length;
  return { total, done, got: have, pct: total ? Math.min(100, Math.floor(((done + part) / total) * 100)) : 0, current: current ? current.text : "" };
}

// The card on the page has a videos bar whenever the course has videos, also
// when every one of them was transcribed before and there is nothing to do.
async function noteLines(id) {
  const crawl = await readCrawl(id);
  if (!crawl) return null;
  if (transcribingCourse === String(id)) return crawl; // the running pass reports them
  const s = await courseJobs(crawl);
  if (!s.videos.length && !s.jobs.length) return crawl;
  const none = new Set();
  return patch(id, (c) => {
    c.tr = Object.assign({ done: 0, total: 0, current: "" }, c.tr, {
      video: lineFor(s.videos, s.have, none, null),
      pictures: lineFor(c.ocrOff ? [] : s.jobs, s.read, none, null),
    });
  });
}

async function transcribeCourse(first) {
  const id = String(first.courseId);
  transcribingCourse = id;
  transcribeCancelled = false;
  passAgain = false;
  const handled = new Set(); // done, failed or skipped in this pass
  let fatal = "";

  try {
    await patch(id, (c) => { delete c.transcribeNote; }); // an old "Stopped by you" ends here
    let crawl = (await readCrawl(id)) || first;
    let state = await courseJobs(crawl);
    // Two lanes on a computer with room for them: a long video never holds back
    // the files. Small computers do one thing at a time.
    let firstSession = null;
    let ramGb = 0;
    // Nothing to read means no helper to start, so nothing to ask it either.
    const work = crawl.status === "running" || nextJobs("all", crawl, state, handled).length;
    if (work && typeof navigator !== "undefined" && navigator.hardwareConcurrency >= 8) {
      firstSession = openSession();
      activeSessions.add(firstSession);
      ramGb = await helperRam(firstSession);
    }
    const kinds = ramGb >= TWO_LANES_GB ? ["video", "pictures"] : ["all"];
    dbg("lanes", { count: kinds.length, ramGb });
    let failed = 0;
    let ocrFailed = 0;
    let stuck = 0;
    let lastError = "";
    let started = false;
    const now = { video: null, pictures: null };

    const report = () => {
      if (transcribeCancelled) return Promise.resolve();
      const left = state.videos.filter((v) => !state.have[v.id] && !handled.has(v.id)).length +
        (crawl.ocrOff ? 0 : state.jobs.filter((j) => !state.read[j.id] && !handled.has(j.id)).length);
      const tr = {
        done: handled.size,
        total: handled.size + left,
        current: [now.video, now.pictures].filter(Boolean).map((x) => x.text).join(" | "),
        // The step being worked on and since when, so a slow one can be named.
        stage: (now.video || now.pictures || {}).stage || "",
        since: (now.video || now.pictures || {}).since || 0,
        video: lineFor(state.videos, state.have, handled, now.video),
        pictures: lineFor(crawl.ocrOff ? [] : state.jobs, state.read, handled, now.pictures),
      };
      const begin = !started;
      started = true;
      return patch(id, (c) => {
        if (begin) {
          c.transcribeAt = new Date().toISOString();
          delete c.transcribeError;
          delete c.transcribeNote;
        }
        c.tr = tr;
        if (c.status !== "running" && c.status !== "error") c.status = "transcribing";
      });
    };
    // The course file gains each result as it lands. One build at a time, so
    // the two lanes can't overwrite each other with an older copy. While the
    // course is still being read it is built when reading ends.
    let building = Promise.resolve();
    const refresh = () => {
      building = building.then(async () => {
        const fresh = await readCrawl(id);
        if (!fresh || fresh.status === "running") return;
        await buildBundle(fresh);
        await patch(id, (c) => { c.bundle = fresh.bundle; c.transcriptCount = fresh.transcriptCount; });
      }).catch((e) => console.error("bundle refresh failed:", e));
      return building;
    };

    let awake = kinds.length;
    const runLane = async (kind, lane) => {
      const session = (lane === 0 && firstSession) || openSession();
      activeSessions.add(session);
      try {
        while (!transcribeCancelled && !fatal) {
          crawl = (await readCrawl(id)) || crawl;
          state = await courseJobs(crawl);
          const item = nextJobs(kind, crawl, state, handled)[0];
          if (!item) {
            // Reading goes on and another lane is busy: more may show up.
            if (crawl.status !== "running" || awake < 2) break;
            awake -= 1;
            await new Promise((resolve) => sleepers.push(resolve));
            awake += 1;
            continue;
          }
          let tries = await triesOf(item.id);
          if (tries >= MAX_TRIES) { stuck += 1; handled.add(item.id); continue; }
          await chrome.storage.local.set({ [tryKeyFor(item.id)]: tries + 1 });
          const line = item.ocr ? "pictures" : "video";
          const name = item.ocr ? item.name : item.title;
          now[line] = { text: name, percent: 0, stage: "start", since: Date.now() };
          await report();
          let best = 0;
          const began = Date.now();
          dbg("job start", { kind: line, id: item.id, tries: tries + 1 });
          const onStage = (stage, percent) => {
            dbg("job step", { id: item.id, stage, percent });
            // Moving forward: not the job that keeps cutting us off.
            const moved = percent > best;
            if (moved) { best = percent; chrome.storage.local.set({ [tryKeyFor(item.id)]: 1 }); }
            const label = stageLabel(stage, percent);
            const same = !moved && now[line] && now[line].stage === stage;
            now[line] = { text: (label ? label + " — " : "") + name, percent: best, stage, since: same ? now[line].since : Date.now() };
            report();
          };
          const run = () => (item.ocr ? ocrOne : transcribeOne)(session, item, onStage);
          try {
            let res;
            try { res = await run(); } catch (e) {
              // Stuck helper or a network hiccup: once more by itself before the student hears of it.
              if (!isPassing((e && e.message) || "")) throw e;
              await new Promise((r) => setTimeout(r, 1500));
              if (transcribeCancelled || fatal) throw e; // Stop: handled below, no new port
              res = await run();
            }
            await chrome.storage.local.set(item.ocr
              ? { [ocrKeyFor(item.id)]: { id: item.id, text: res.text || "", source: res.source || "ocr", at: new Date().toISOString() } }
              : { [txKeyFor(item.id)]: { id: item.id, title: item.title, text: res.text, source: res.source || "", at: new Date().toISOString() } });
            await chrome.storage.local.remove(tryKeyFor(item.id));
            handled.add(item.id);
            if (!item.ocr) await chrome.storage.local.remove(txErrKeyFor(item.id));
            dbg("job done", { id: item.id, ms: Date.now() - began, source: res.source, textChars: (res.text || "").length });
            now[line] = null;
            state = await courseJobs(crawl);
            await refresh();
            await report();
          } catch (e) {
            now[line] = null;
            if (transcribeCancelled) { await chrome.storage.local.remove(tryKeyFor(item.id)); break; }
            const msg = (e && e.message) || (item.ocr ? "picture reading failed" : "transcription failed");
            if (item.ocr && isOcrMissing(msg)) {
              await chrome.storage.local.remove(tryKeyFor(item.id));
              state.jobs.forEach((j) => handled.add(j.id));
              await patch(id, (c) => { c.ocrOff = true; });
              // An older helper (no OCR command at all): the popup offers the update.
              if (/unknown command/i.test(msg)) await chrome.storage.local.set({ helperOutdated: true });
              continue;
            }
            console.error("could not read " + item.id + ":", e);
            dbg("job failed", { id: item.id, ms: Date.now() - began, message: msg });
            if (isFatalHostError(msg)) {
              fatal = msg; // helper missing or broken: the bundle keeps the links
              closeSessions();
              break;
            }
            // One bad file: skip it, do the rest. A stall keeps its count.
            if (!/^stalled/.test(msg)) await chrome.storage.local.remove(tryKeyFor(item.id));
            if (item.ocr) ocrFailed += 1; else failed += 1;
            lastError = msg;
            handled.add(item.id);
            if (!item.ocr) {
              const why = HTErrors.explain(msg);
              await chrome.storage.local.set({ [txErrKeyFor(item.id)]: { name: item.title, title: why.title, fix: why.fix, steps: why.steps, action: why.action } });
            }
            await report();
          }
        }
      } finally {
        now[kind === "pictures" ? "pictures" : "video"] = null;
        session.close();
        activeSessions.delete(session);
        awake -= 1;
        wakeLanes();
      }
    };
    await Promise.all(kinds.map(runLane));
    await building;

    crawl = await readCrawl(id);
    if (!crawl) return null;
    state = await courseJobs(crawl);
    const notes = [];
    if (failed && !fatal) notes.push(failed + " video(s) could not be transcribed (" + lastError + ").");
    if (ocrFailed && !fatal) notes.push(ocrFailed + " picture(s) could not be read.");
    if (stuck) notes.push(stuck + " file(s) were skipped: they stopped the computer " + MAX_TRIES + " times. Press Get the missing videos to try again.");
    if (crawl.ocrOff && state.jobs.some((j) => !state.read[j.id])) notes.push("Pictures were not read: run the helper setup again to add the picture reader.");
    if (transcribeCancelled) notes.splice(0, notes.length, "Stopped by you; re-crawl to finish the rest.");

    const reading = crawl.status === "running";
    // Built as the course will read once the pass is over, not as "still working".
    if (!reading) {
      const final = Object.assign({}, crawl, { status: "done", transcribeError: fatal || "", transcribeNote: notes.join(" ") });
      await buildBundle(final);
      crawl.bundle = final.bundle;
      crawl.transcriptCount = final.transcriptCount;
    }
    const count = Object.keys(state.have).length;
    return await patch(id, (c) => {
      if (!reading) { c.bundle = crawl.bundle; c.transcriptCount = crawl.transcriptCount; }
      if (fatal) c.transcribeError = fatal;
      if (notes.length) c.transcribeNote = notes.join(" ");
      if (c.status === "running") return;
      if (c.status === "transcribing") c.status = "done";
      const all = lineFor(state.videos, state.have, handled, null);
      const read = lineFor(c.ocrOff ? [] : state.jobs, state.read, handled, null);
      c.tr = { done: count, total: state.videos.length, current: "", video: all, pictures: read };
    });
  } finally {
    closeSessions();
    transcribingCourse = "";
    // Something new arrived while the lanes were finishing.
    if (passAgain && !transcribeCancelled && !fatal) {
      const fresh = await readCrawl(id);
      const state = fresh && (await courseJobs(fresh));
      if (state && (fresh.status === "transcribing" || nextJobs("all", fresh, state, handled).length)) queueTranscription(fresh);
    }
    await processTranscriptionQueue();
  }
}

const isTranscribing = (id) => transcribingCourse === String(id) || transcriptionQueue.some((c) => String(c.courseId) === String(id));

// A browser restart or update cuts a pass short and leaves it "transcribing".
async function resumeInterrupted() {
  const all = await chrome.storage.local.get(null);
  Object.keys(all).forEach((k) => {
    if (k.startsWith("crawl:") && all[k] && all[k].status === "transcribing") queueTranscription(all[k]);
  });
}

// A student's Stop holds until they ask again.
const stoppedByStudent = (c) => c.status === "cancelled" || /Stopped by you/.test(c.transcribeNote || "");

async function cancelTranscription(crawl) {
  // Stopping one course must not stop the pass that is running for another.
  if (crawl) transcriptionQueue = transcriptionQueue.filter((c) => String(c.courseId) !== String(crawl.courseId));
  if (!crawl || !transcribingCourse || transcribingCourse === String(crawl.courseId)) {
    transcribeCancelled = true;
    closeSessions();
    wakeLanes();
  }
  if (!crawl) return null;
  crawl.status = "done";
  crawl.transcribeNote = "Stopped by you; re-crawl to finish the rest.";
  crawl.tr = { done: crawl.transcriptCount || 0, total: (crawl.tr && crawl.tr.total) || 0, current: "" };
  await buildBundle(crawl);
  return save(crawl);
}

// Rebuild after a cancelled/failed pass or a recycled service worker.
async function rebuild(crawl) {
  if (!crawl) return null;
  // A long video can be silent for a long time; it is still being transcribed.
  if (isTranscribing(crawl.courseId)) return crawl;
  // Left "transcribing" with nothing running: carry on where it stopped.
  if (crawl.status === "transcribing" && queueTranscription(crawl)) return crawl;
  crawl.status = "done";
  crawl.tr = { done: 0, total: 0, current: "" };
  await buildBundle(crawl);
  return save(crawl);
}

// A YouTube page the student asked to copy: its words, made once and cached like
// any course video. One at a time, so two presses never start two readers.
let webReading = "";
async function webVideo(url) {
  const [item] = HTTranscripts.collect([{ videos: [{ url }] }]);
  if (!item || !item.yt) return { state: "none" };
  const have = (await readTranscripts([item]))[item.id];
  if (have) return { state: "done", text: HTTranscripts.cleanText(have.text) };
  const key = txErrKeyFor(item.id);
  const failed = (await chrome.storage.local.get(key))[key];
  // No await between this check and taking the reader, or two videos could both take it.
  if (webReading) return { state: webReading === item.id ? "working" : "busy" };
  // Told once; the next press tries again. The record stays: a course export may need it.
  // Kept on the record itself: the worker is stopped when idle and forgets variables.
  if (failed && !failed.told) {
    await chrome.storage.local.set({ [key]: Object.assign({}, failed, { told: true }) });
    return { state: "error", title: failed.title, fix: failed.fix };
  }
  webReading = item.id;
  (async () => {
    let session = null;
    try {
      session = openSession();
      const res = await transcribeOne(session, item, () => {});
      await chrome.storage.local.set({ [txKeyFor(item.id)]: { id: item.id, title: item.title, text: res.text, source: res.source || "", at: new Date().toISOString() } });
      await chrome.storage.local.remove(key);
    } catch (e) {
      const why = HTErrors.explain((e && e.message) || "transcription failed");
      await chrome.storage.local.set({ [key]: { name: item.title, title: why.title, fix: why.fix, steps: why.steps, action: why.action } });
    } finally {
      if (session) session.close();
      webReading = "";
    }
  })();
  return { state: "working" };
}

async function handle(msg) {
  const courseId = msg.courseId ? String(msg.courseId) : "";
  if (msg.action === "crawlGet") return readCrawl(courseId);
  if (msg.action === "bundleGet") {
    if (!courseId) return null;
    const key = bundleKeyFor(courseId);
    const data = await chrome.storage.local.get(key);
    return data[key] || null;
  }
  if (msg.action === "crawlClear") {
    if (courseId) {
      const gone = await readCrawl(courseId);
      const reasons = HTTranscripts.collect((gone && gone.pages) || []).map((v) => txErrKeyFor(v.id));
      await chrome.storage.local.remove([keyFor(courseId), bundleKeyFor(courseId), HTProgress.keyFor(courseId), ...reasons]);
      await clearBadge();
    }
    return { ok: true };
  }
  if (msg.action === "transcribeCancel") {
    return cancelTranscription(await readCrawl(courseId));
  }
  if (msg.action === "bundleRebuild") {
    return rebuild(await readCrawl(courseId));
  }
  // Start (or retry) the transcript pass without re-crawling the course.
  if (msg.action === "transcribeStart") {
    const crawl = await readCrawl(courseId);
    if (!crawl) return { ok: false, error: "Crawl the course first." };
    if (crawl.status === "running") return { ok: false, error: "Crawl still running; transcripts start when it ends." };
    // The student asked: give files that were skipped as stuck another chance.
    if (msg.manual) {
      const ids = HTTranscripts.collect(crawl.pages).concat(HTOcr.collect(crawl.pages)).map((x) => tryKeyFor(x.id));
      if (ids.length) await chrome.storage.local.remove(ids);
    }
    const missing = await missingTranscripts(crawl);
    if (!missing) return { ok: true, queued: false, missing: 0 };
    return { ok: true, queued: queueTranscription(crawl), missing };
  }
  // After the helper is installed: transcribe every captured course that still
  // has videos without text.
  if (msg.action === "transcribeAll") {
    const all = await chrome.storage.local.get(null);
    const queued = [];
    for (const key of Object.keys(all)) {
      if (!key.startsWith("crawl:")) continue;
      const crawl = all[key];
      if (!crawl || crawl.status === "running") continue;
      if (crawl.ocrOff) { delete crawl.ocrOff; await patch(crawl.courseId, (c) => { delete c.ocrOff; }); } // the helper was just (re)installed
      if (stoppedByStudent(crawl)) continue;
      if ((await missingTranscripts(crawl)) && queueTranscription(crawl)) queued.push(crawl.courseTitle || crawl.courseId);
    }
    return { ok: true, queued };
  }
  // MCP bridge actions (read-only, require approval)
  if (msg.action === "mcpPairingCheck") {
    return { approved: await mcpIsApproved() };
  }
  if (msg.action === "mcpApprove") {
    return mcpApprove();
  }
  if (msg.action === "mcpRevoke") {
    return mcpRevoke();
  }
  if (msg.action && msg.action.startsWith("mcp")) {
    const tool = msg.action.replace(/^mcp/, (s) => s.charAt(3).toLowerCase() + s.slice(4));
    return handleMcp(msg);
  }
  if (!courseId) return { error: "courseId missing" };

  // Sent before every page; patch() reads the course itself, so once is enough.
  if (msg.action === "crawlProgress") {
    const move = (c) => {
      c.done = msg.done || 0;
      c.total = msg.total || 0;
      c.current = msg.current || "";
      c.status = "running";
      c.updatedAt = new Date().toISOString();
    };
    const moved = await patch(courseId, move);
    if (moved) return moved;
    const fresh = blankCrawl(courseId);
    move(fresh);
    return save(fresh);
  }

  let crawl = await readCrawl(courseId);
  switch (msg.action) {
    case "crawlReset": {
      const resume = !!(msg.resume && crawl && (crawl.pages || []).length);
      const next = blankCrawl(courseId, msg.courseTitle || (crawl && crawl.courseTitle) || "");
      if (crawl && crawl.skipWeeks) next.skipWeeks = crawl.skipWeeks;
      if (resume) {
        next.pages = crawl.pages;
        next.done = crawl.done || 0;
        next.total = crawl.total || 0;
      }
      await chrome.storage.local.remove(bundleKeyFor(courseId));
      return save(next);
    }
    case "crawlWeeks": {
      if (!crawl) return null;
      crawl.skipWeeks = (msg.skip || []).map(String);
      crawl = await save(crawl);
      crawl = (await noteLines(courseId)) || crawl;
      wakeLanes();
      if (crawl.status === "done" && !stoppedByStudent(crawl) && !crawl.transcribeError && (await autoConfig()).transcribe !== false && (await missingTranscripts(crawl))) queueTranscription(crawl);
      return crawl;
    }
    case "crawlPage": {
      const page = msg.page || {};
      const url = page.source_url || "";
      const add = (c) => {
        if (!url || !c.pages.some((p) => p && p.source_url === url)) c.pages = c.pages.concat([page]);
        if (page.type === "course_home" && page.title && !c.courseTitle) c.courseTitle = page.title;
        c.status = "running";
        c.error = "";
        c.updatedAt = new Date().toISOString();
      };
      // patch() reads and writes in one step, so the video pass is never overwritten.
      crawl = await patch(courseId, add);
      if (!crawl) {
        const fresh = blankCrawl(courseId);
        add(fresh);
        crawl = await save(fresh);
      }
      if ((page.videos || []).length) crawl = (await noteLines(courseId)) || crawl;
      // Videos hosted elsewhere are transcribed while the reading goes on.
      if (!crawl.transcribeError && HTTranscripts.collect([page]).some((v) => !v.file)) {
        if ((await autoConfig()).transcribe !== false) queueTranscription(crawl);
      }
      return crawl;
    }
    case "crawlDone":
    case "crawlCancel":
    case "crawlError": {
      if (!crawl) crawl = blankCrawl(courseId);
      crawl.status = msg.action === "crawlDone" ? "done" : msg.action === "crawlCancel" ? "cancelled" : "error";
      // Remember which version captured it, so an update can recapture old copies.
      crawl.extVersion = chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "";
      crawl.error = msg.action === "crawlError" ? msg.error || "unknown error" : "";
      crawl.current = "";
      if (msg.action !== "crawlDone") stopPass(courseId);
      // Say at once that work is left, so the card on the page does not end early.
      const auto = msg.action === "crawlDone" && (crawl.pages || []).length ? await autoConfig() : null;
      const more = !!auto && auto.transcribe !== false;
      if (more && (await missingTranscripts(crawl))) crawl.status = "transcribing";
      // Change only these fields: the video pass may have written since we read.
      const { status, extVersion, error } = crawl;
      const finish = (c) => Object.assign(c, { status, extVersion, error, current: "" });
      crawl = (await patch(courseId, finish)) || (await save(crawl));

      // Build the unified bundle as soon as the course is captured (also for
      // cancelled crawls, so partial notes are still usable).
      if (crawl.status !== "error" && (crawl.pages || []).length) {
        try {
          await buildBundle(crawl);
          await patch(courseId, (c) => { c.bundle = crawl.bundle; c.transcriptCount = crawl.transcriptCount; delete c.bundleError; });
        } catch (e) {
          const bundleError = (e && e.message) || String(e);
          await patch(courseId, (c) => { c.bundleError = bundleError; });
        }
      }
      // A finished course gets the local transcript pass. It's queued so each
      // course gets its own transcription instead of being silently skipped
      // when another course is already being transcribed. crawlDone returns
      // immediately; the queue processor runs transcription in the background.
      crawl = (await noteLines(courseId)) || crawl;
      if (more) queueTranscription(crawl);
      return crawl;
    }
    default:
      return { error: "unknown action " + msg.action };
  }
}

// --- MCP bridge -------------------------------------------------------------
// Read-only MCP tool handlers. Requires mcp:approved in storage (set by the
// user via the extension UI). The extension initiates connectNative(MCP_HOST)
// when approved; the MCP server connects to localhost:18765 via host.py.
let mcpPort = null;

async function mcpIsApproved() {
  const { [mcpKey]: approved } = await chrome.storage.local.get(mcpKey);
  return approved === true;
}

async function mcpApprove() {
  await chrome.storage.local.set({ [mcpKey]: true });
  try {
    await openMcpPort();
    return { ok: true };
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    return { ok: true, warning: "MCP bridge enabled, but the local MCP host is not connected yet: " + msg + ". Install the MCP host (mcp-server/install.ps1 or install.sh), then reload the extension." };
  }
}

async function mcpRevoke() {
  await chrome.storage.local.set({ [mcpKey]: false });
  if (mcpPort) {
    try { mcpPort.disconnect(); } catch (e) { /* already gone */ }
    mcpPort = null;
  }
  return { ok: true };
}

async function openMcpPort() {
  if (mcpPort) return mcpPort;
  try {
    mcpPort = chrome.runtime.connectNative(MCP_HOST);
  } catch (e) {
    mcpPort = null;
    throw e;
  }
  mcpPort.onMessage.addListener((msg) => {
    answerMcpRequest(msg)
      .then((res) => {
        try { if (mcpPort) mcpPort.postMessage(res); } catch (e) { /* host gone */ }
      })
      .catch((e) => {
        try { if (mcpPort) mcpPort.postMessage({ id: msg && msg.id, ok: false, error: (e && e.message) || String(e) }); } catch (err) { /* host gone */ }
      });
  });
  mcpPort.onDisconnect.addListener((p) => {
    const err = (p && p.error) || chrome.runtime.lastError; // Firefox: port.error
    if (err && err.message) console.warn("MCP host disconnected:", err.message);
    mcpPort = null;
  });
  return mcpPort;
}

// MCP bridge: extension answers read-only tool requests coming from the local MCP host.
async function answerMcpRequest(msg) {
  const id = msg && msg.id;
  const tool = msg && (msg.tool || msg.action || "");
  const args = (msg && msg.args) || {};
  try {
    const approved = await mcpIsApproved();
    if (!approved) throw new Error("MCP bridge not approved. Enable it in CourseLens options.");
    const result = await handleMcp({ action: "mcp", tool, args });
    return { id, ok: true, result };
  } catch (e) {
    return { id, ok: false, error: e && e.message ? e.message : String(e) };
  }
}

async function handleMcp(msg) {
  const { tool, args } = msg;
  switch (tool) {
    case "list_courses": {
      const keys = await chrome.storage.local.get(null);
      const courses = [];
      for (const [k, v] of Object.entries(keys)) {
        if (k.startsWith("crawl:") && v && v.courseId) {
          courses.push({
            courseId: v.courseId,
            courseTitle: v.courseTitle || "",
            status: v.status || "unknown",
            pages: (v.pages || []).length,
            updatedAt: HTProgress.merge(v, keys[HTProgress.keyFor(v.courseId)]).updatedAt || "",
          });
        }
      }
      return { courses };
    }
    case "get_page": {
      const { courseId, pageIndex, sourceUrl } = args || {};
      const crawl = await readCrawl(courseId);
      if (!crawl) return { error: "course not found" };
      let page;
      if (sourceUrl) {
        page = (crawl.pages || []).find((p) => p && p.source_url === sourceUrl);
      } else if (pageIndex !== undefined) {
        page = (crawl.pages || [])[pageIndex];
      }
      if (!page) return { error: "page not found" };
      return { page };
    }
    case "get_assignment_criteria": {
      const { courseId } = args || {};
      const crawl = await readCrawl(courseId);
      if (!crawl) return { error: "course not found" };
      const briefs = (crawl.pages || [])
        .map((p) => ({ title: p.title, source_url: p.source_url, criteria: HTBundle.parseCriteria(p) }))
        .filter((b) => b.criteria.length);
      const assignments = (crawl.pages || []).filter((p) => p && p.type === "assignment");
      const criteria = assignments.map((a) => ({
        title: a.title,
        source_url: a.source_url,
        deadlines: a.deadlines || [],
        hasBundle: !!crawl.bundle,
      }));
      return { courseId, briefs, assignments: criteria };
    }
    case "search_course": {
      const { courseId, query } = args || {};
      const q = (query || "").toLowerCase();
      const keys = await chrome.storage.local.get(null);
      const results = [];
      for (const [k, v] of Object.entries(keys)) {
        if (!k.startsWith("crawl:")) continue;
        const crawl = v;
        if (courseId && crawl.courseId !== courseId) continue;
        for (const p of (crawl.pages || [])) {
          const haystack = ((p.title || "") + " " + (p.markdown || "")).toLowerCase();
          if (q && haystack.includes(q)) {
            results.push({
              courseId: crawl.courseId,
              courseTitle: crawl.courseTitle || "",
              title: p.title || "",
              type: p.type || "",
              source_url: p.source_url || "",
              snippet: p.markdown ? p.markdown.slice(0, 200) : "",
            });
          }
        }
      }
      return { results };
    }
    default:
      return { error: "unknown MCP tool: " + tool };
  }
}

let chain = Promise.resolve();
function enqueue(msg) {
  const run = chain.then(() => handle(msg));
  chain = run.catch(() => {});
  return run;
}

// --- Microsoft Teams -------------------------------------------------------
// Teams and its SharePoint file frames are optional sites: nothing runs there
// until the student allows them from the popup. Then the reader is registered
// for exactly the allowed sites (and removed again if access is taken away).
const TEAMS_SCRIPTS = [
  { id: "htu-teams", hosts: "hosts", allFrames: false, js: ["lib/progress.js", "lib/pagebar.js", "lib/html2md.js", "lib/auto-rule.js", "content/teams.js"] },
  // The Shared tab is a SharePoint iframe: it also reads the files, so it gets the file readers.
  { id: "htu-teams-files", hosts: "file_hosts", allFrames: true,
    js: ["vendor/pdfjs/pdf.min.js", "lib/pdf.js", "lib/office.js", "lib/filetext.js", "lib/progress.js", "lib/html2md.js", "lib/auto-rule.js", "content/teams.js"] },
  // A meeting recording's page (OneDrive/Stream): it only answers when asked, see readRecording().
  { id: "htu-teams-video", hosts: "video_hosts", allFrames: false, js: ["content/stream.js"] },
];

async function currentConfig() {
  try {
    const s = await chrome.storage.local.get("auto-update:config");
    const c = s["auto-update:config"] && s["auto-update:config"].config;
    if (c && c.teams) return c;
  } catch (e) { /* fall back to the bundled copy */ }
  return (await fetch(chrome.runtime.getURL("config.json"))).json();
}

async function syncTeamsScripts() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts || !chrome.permissions) return {};
  const t = (await currentConfig()).teams;
  if (!t) return {};
  const registered = new Map((await chrome.scripting.getRegisteredContentScripts()).map((s) => [s.id, s]));
  const out = {};
  for (const s of TEAMS_SCRIPTS) {
    const matches = t[s.hosts] || [];
    const allowed = !!matches.length && (await chrome.permissions.contains({ origins: matches }));
    const had = registered.get(s.id);
    const same = had && JSON.stringify(had.matches) === JSON.stringify(matches) && JSON.stringify(had.js) === JSON.stringify(s.js);
    if (had && (!allowed || !same)) await chrome.scripting.unregisterContentScripts({ ids: [s.id] });
    if (allowed && !same) {
      await chrome.scripting.registerContentScripts([{
        id: s.id, matches, js: s.js, runAt: "document_idle", allFrames: s.allFrames,
      }]);
    }
    out[s.id] = allowed;
  }
  return out;
}

// --- Meeting recordings: read the transcript Teams/Stream already made --------
// The recording page is opened in the student's own browser (their session does
// the signing in; nothing is read or kept from it), asked once for its transcript
// panel, and closed again. One recording at a time, only on the allowed hosts.
const originOf = (pattern) => String(pattern).replace(/\/\*$/, "");
let videoChain = Promise.resolve();

async function readRecording(url, active) {
  const cfg = (await currentConfig()).teams || {};
  const v = cfg.video || {};
  let u;
  try { u = new URL(url); } catch (e) { return { ok: false, error: "That link is not a web address." }; }
  if (u.protocol !== "https:" || !(cfg.video_hosts || []).some((p) => originOf(p) === u.origin)) return { ok: false, error: "That recording is not on an allowed site." };
  const tab = await chrome.tabs.create({ url: u.href, active: !!active });
  try {
    await new Promise((resolve) => {
      const done = () => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); resolve(); };
      const on = (id, info) => { if (id === tab.id && info.status === "complete") done(); };
      const t = setTimeout(done, v.open_wait_ms || 45000);
      chrome.tabs.onUpdated.addListener(on);
      chrome.tabs.get(tab.id).then((x) => { if (x && x.status === "complete") done(); }).catch(() => {});
    });
    // The page script may need a moment after the load; ask until it answers.
    const give = Date.now() + (v.read_wait_ms || 90000);
    let last = "";
    while (Date.now() < give) {
      const now = await chrome.tabs.get(tab.id).catch(() => null);
      if (!now) return { ok: false, error: "The recording tab was closed." };
      let host = "";
      try { host = new URL(now.url || now.pendingUrl || "").origin; } catch (e) { /* still loading */ }
      if (host && host !== u.origin) return { ok: false, error: "The recording asked you to sign in first. Open it once in your browser, sign in, then capture again." };
      try {
        const r = await chrome.tabs.sendMessage(tab.id, { action: "streamTranscript", options: v });
        if (r) return r;
      } catch (e) { last = (e && e.message) || ""; }
      await new Promise((r) => setTimeout(r, 1000));
    }
    return { ok: false, error: "The recording page did not answer" + (last ? " (" + last + ")" : "") + "." };
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

// --- Other universities ----------------------------------------------------
// A student adds their own Moodle site (setup page or popup); the page saves it
// to storage, asks the browser for that one site, and this registers the same
// course reader there. Allowed in the browser = reader runs; removed = reader goes.
async function syncSiteScripts() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts || !chrome.permissions) return {};
  const stored = (await chrome.storage.local.get(HTSite.KEY))[HTSite.KEY];
  const sites = Array.isArray(stored) ? stored : [];
  const reader = ((chrome.runtime.getManifest().content_scripts || [])[0] || {}).js || [];
  const have = new Map((await chrome.scripting.getRegisteredContentScripts()).filter((s) => s.id.indexOf("site:") === 0).map((s) => [s.id, s]));
  const out = {};
  const wanted = new Set();
  for (const site of sites) {
    const origin = HTSite.normalizeOrigin(site && site.origin);
    if (!origin || HTSite.isHtu(origin)) continue; // HTU is already in the manifest
    const id = "site:" + origin;
    const matches = [HTSite.matchPattern(origin)];
    const allowed = await chrome.permissions.contains({ origins: matches });
    const had = have.get(id);
    const same = had && JSON.stringify(had.matches) === JSON.stringify(matches) && JSON.stringify(had.js) === JSON.stringify(reader);
    if (allowed) wanted.add(id);
    if (had && (!allowed || !same)) await chrome.scripting.unregisterContentScripts({ ids: [id] });
    if (allowed && !same) {
      await chrome.scripting.registerContentScripts([{ id, matches, js: reader, runAt: "document_idle", persistAcrossSessions: true }]);
    }
    out[origin] = allowed;
  }
  // A site the student removed: take its reader away too.
  const gone = [...have.keys()].filter((id) => !wanted.has(id) && !sites.some((s) => "site:" + HTSite.normalizeOrigin(s && s.origin) === id));
  if (gone.length) await chrome.scripting.unregisterContentScripts({ ids: gone });
  return out;
}

const syncTeamsQuietly = () => {
  syncTeamsScripts().catch((e) => console.warn("Teams scripts:", e));
  syncSiteScripts().catch((e) => console.warn("University sites:", e));
};
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(syncTeamsQuietly);
  chrome.permissions.onRemoved.addListener(syncTeamsQuietly);
}
const resumeQuietly = () => { resumeInterrupted().catch((e) => console.warn("Resume transcripts:", e)); };
if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(syncTeamsQuietly);
  chrome.runtime.onStartup.addListener(resumeQuietly);
}

// What the saved log says about this computer. No course content, no names.
async function debugEnv() {
  const all = await chrome.storage.local.get(null);
  const captured = Object.keys(all).filter((k) => k.startsWith("crawl:") && all[k]).map((k) => {
    const c = HTProgress.merge(all[k], all[HTProgress.keyFor(all[k].courseId)]);
    return { course: c.courseId, status: c.status, pages: (c.pages || []).length, textChars: JSON.stringify(c).length,
      error: c.error, transcribeError: c.transcribeError, note: c.transcribeNote, updated: c.updatedAt };
  });
  const nav = typeof navigator !== "undefined" ? navigator : {};
  return {
    version: chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "",
    browser: nav.userAgent, threads: nav.hardwareConcurrency, memoryGB: nav.deviceMemory,
    helper: await helperState(), captured,
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.action !== "string") return;
  if (msg.action === "debugLog") {
    if (globalThis.HTDebug) HTDebug.add(msg.entry, msg.urgent);
    return;
  }
  if (msg.action === "debugFlush" || msg.action === "debugClear") {
    const job = !globalThis.HTDebug ? Promise.resolve() : msg.action === "debugClear" ? HTDebug.clear() : HTDebug.flush();
    Promise.resolve(job).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.action === "debugEnv") {
    debugEnv().then(sendResponse, (e) => sendResponse({ error: (e && e.message) || String(e) }));
    return true;
  }
  if (msg.action !== "wait") dbg("request " + msg.action, { course: msg.courseId, fromTab: !!(sender && sender.tab), done: msg.done, total: msg.total });
  if (msg.action === "gdocRead") {
    readGoogleDoc(msg.url).then(sendResponse, (e) => sendResponse({ ok: false, error: (e && e.message) || String(e) }));
    return true;
  }
  if (msg.action === "configGet") {
    currentConfig().then(sendResponse, () => sendResponse(null));
    return true;
  }
  // The Teams capture reports its percent here so the toolbar icon shows it,
  // like the course crawl does (the badge is only the percent, never content).
  if (msg.action === "teamsBadge") {
    const pct = Math.max(0, Math.min(100, Number(msg.percent) || 0));
    const badge = msg.status === "running" ? { text: pct + "%", title: "CourseLens: reading Teams " + pct + "%" + (msg.team ? " — " + msg.team : ""), color: "#47399c" }
      : msg.status === "error" ? { text: "!", title: "CourseLens: Teams capture needs attention — open the popup", color: "#47399c" }
      : { text: "", title: "CourseLens", color: "#47399c" };
    setBadge(badge.text, badge.title, badge.color).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: true }));
    return true;
  }
  if (msg.action === "teamsVideo") {
    // Quietly in the background first; if that page draws nothing there, once more in front.
    const run = videoChain.then(async () => {
      let r = await readRecording(msg.url, false);
      if (r && r.ok && !(r.lines && r.lines.length) && /No transcript found/.test(r.note || "")) r = (await readRecording(msg.url, true)) || r;
      return r;
    });
    videoChain = run.catch(() => {});
    run.then(sendResponse, (e) => sendResponse({ ok: false, error: (e && e.message) || String(e) }));
    return true;
  }
  if (msg.action === "sitesSync") {
    syncSiteScripts().then(sendResponse, (e) => sendResponse({ error: (e && e.message) || String(e) }));
    return true;
  }
  if (msg.action === "teamsSync") {
    syncTeamsScripts().then(sendResponse, (e) => sendResponse({ error: (e && e.message) || String(e) }));
    return true;
  }
  // A hidden tab's timers slow to one a minute; the reader waits here instead.
  if (msg.action === "wait") {
    setTimeout(() => sendResponse({ ok: true }), Math.min(5000, Math.max(0, Number(msg.ms) || 0)));
    return true;
  }
  // transcribeCancel must run outside the enqueue chain: if a transcription
  // is waiting on the native host inside handle(), enqueue would block and
  // the cancel could never reach it (deadlock).
  if (msg.action === "transcribeCancel") {
    const courseId = msg.courseId ? String(msg.courseId) : "";
    readCrawl(courseId).then((crawl) => cancelTranscription(crawl))
      .then((result) => sendResponse(result || { ok: true }))
      .catch((e) => sendResponse({ error: e && e.message ? e.message : String(e) }));
    return true;
  }
  if (msg.action === "webVideo") {
    webVideo(String(msg.url || "")).then(sendResponse, (e) => sendResponse({ state: "error", title: "The video could not be read", fix: (e && e.message) || String(e) }));
    return true;
  }
  // Firefox only: the crawl hands files here because pdf.js can't run in its
  // content scripts. Runs beside the crawl queue so it never blocks it.
  if (msg.action === "fileExtract") {
    const isPdf = msg.kind === "pdf";
    if (isPdf && !globalThis.HTPdf) { sendResponse({ error: "PDF reader not available here" }); return; }
    (isPdf ? HTPdf.extractPdf(msg.bytes) : HTFiles.extractFile(msg.bytes, msg.kind))
      .then((r) => sendResponse({ markdown: r.markdown, pages: r.pages, pageCount: r.pageCount, truncated: r.truncated, thinPages: r.thinPages, garbledPages: r.garbledPages }))
      .catch((e) => sendResponse({ error: e && e.message ? e.message : String(e) }));
    return true;
  }
  const isCrawl = msg.action.startsWith("crawl") || msg.action === "bundleGet" ||
    msg.action === "bundleRebuild" || msg.action === "transcribeStart" ||
    msg.action === "transcribeAll" || msg.action.startsWith("mcp");
  if (!isCrawl) return;
  const asked = Date.now();
  enqueue(msg)
    .then((result) => {
      const ms = Date.now() - asked;
      if (ms > 500) dbg("slow request", { action: msg.action, ms });
      sendResponse(result);
    })
    .catch((e) => {
      dbg("request failed", { action: msg.action, message: (e && e.message) || String(e) });
      sendResponse({ error: e && e.message ? e.message : String(e) });
    });
  return true; // async response
});

// The helper version this extension needs (host.py HELPER_VERSION).
const HELPER_REQUIRED = 11;

// Asks the installed helper which version it is. Resolves "none" (not
// installed or not starting), "old" or "current"; never rejects.
function helperState() {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(() => finish("none"), 60000); // a cold start can be slow
    try {
      const port = chrome.runtime.connectNative(HOST);
      port.onMessage.addListener((msg) => {
        // Any answer without the version, "unknown command" included, is an old helper.
        noteReader(msg && msg.version).catch(() => {});
        finish(msg && Number(msg.version) >= HELPER_REQUIRED ? "current" : msg ? "old" : "none");
        try { port.disconnect(); } catch (e) { /* gone */ }
      });
      port.onDisconnect.addListener(() => finish("none"));
      port.postMessage({ id: 1, cmd: "info" }); // answers without loading Whisper
    } catch (e) {
      finish("none");
    }
  });
}

// After an extension update: a student with an older helper gets the update
// page once (same one-click installer); the popup keeps a reminder until done.
// Students who never installed the helper see nothing new.
async function checkHelperAfterUpdate() {
  const st = await helperState();
  await chrome.storage.local.set({ helperOutdated: st === "old" });
  // Once per needed version: every later update would open the same page again.
  if (st === "old" && (await chrome.storage.local.get("helperPrompted")).helperPrompted !== HELPER_REQUIRED) {
    await chrome.storage.local.set({ helperPrompted: HELPER_REQUIRED });
    try { chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#install") }); } catch (e) { /* no tabs API in tests */ }
  }
  return st;
}

// When the browser opens: a quiet reminder on the icon. It reads what is already
// known (the update check above and the setup page keep helperOutdated), so it
// never starts the video reader on a weak laptop. The popup banner stays.
async function checkAtStart() {
  if (globalThis.HTUpdates) await HTUpdates.askStore();
  if ((await chrome.storage.local.get("helperOutdated")).helperOutdated) {
    await setBadge("NEW", "CourseLens: your video reader needs a quick update. Click here.");
  }
  const ready = (await chrome.storage.local.get("updateReady")).updateReady;
  if (ready && globalThis.HTUpdates && HTUpdates.newer(ready, chrome.runtime.getManifest().version)) {
    await setBadge("NEW", "CourseLens " + ready + " is ready. Click here to update.");
  }
  const latest = globalThis.HTUpdates ? await HTUpdates.newerRelease() : "";
  if (latest) await setBadge("NEW", "CourseLens " + latest + " is out. Click here to get it.");
}
if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => checkAtStart().catch((e) => console.error("start check:", e)));
}

// The browser has downloaded a new version and is waiting for a quiet moment.
if (chrome.runtime.onUpdateAvailable) {
  chrome.runtime.onUpdateAvailable.addListener((d) => {
    chrome.storage.local.set({ updateReady: d.version }).then(() => setBadge("NEW", "CourseLens " + d.version + " is ready. Click here to update."))
      .catch((e) => console.error("update notice:", e));
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  // First install: ask the setup questions.
  if (details && details.reason === "install") {
    try { chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html") }); } catch (e) { /* no tabs API in tests */ }
  }
  if (details && details.reason === "update") checkHelperAfterUpdate().catch((e) => console.error("helper check:", e));
  chrome.storage.sync.get("profile", (d) => {
    if (!d.profile) chrome.storage.sync.set({ profile: { major: "", courses: "", language: "English" } });
  });
  chrome.storage.local.get(mcpKey, (d) => {
    if (d[mcpKey] === undefined) chrome.storage.local.set({ [mcpKey]: false });
  });
  syncTeamsQuietly(); // keeps the Teams reader in step with a new version's files
  resumeQuietly();
});

// Every time the background wakes up, pick up work that was cut off.
resumeQuietly();

// Auto-update: periodically fetch hosted config and apply if newer.
if (!globalThis.HT_AUTO_UPDATE_DISABLED) {
  AutoUpdate.init({
    checkIntervalMs: 6 * 60 * 60 * 1000, // 6 hours
    onUpdate: (result) => {
      console.log("Auto-update applied config v" + result.config.config_version);
    },
    onError: (e) => {
      console.error("Auto-update failed:", e);
    },
  });
}
