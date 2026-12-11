// Service worker: owns crawl state + the transcript pass.
// Fetching course pages stays in the content script (student's page session);
// transcripts come from a local native host (yt-dlp + Whisper) - no cloud, no keys.
// Chrome runs this as a service worker; Firefox loads the libs first via
// background.scripts (see tools/store/package.js), where importScripts is absent.
if (typeof importScripts === "function") importScripts("../lib/office.js", "../lib/bundle.js", "../lib/transcripts.js", "../lib/auto-update.js");

const HOST = "com.htu.bridge.transcriber";
const MCP_HOST = "com.htu.bridge.mcp";
const MCP_PORT = 18765;
const keyFor = (courseId) => "crawl:" + courseId;
const bundleKeyFor = (courseId) => "bundle:" + courseId;
const txKeyFor = (videoId) => "tx:" + videoId;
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
  const data = await chrome.storage.local.get(key);
  return data[key] || null;
}

// All writes go through one chain so a background transcription pass and a
// popup message can never overwrite each other mid-save.
let saveChain = Promise.resolve();

async function setBadge(text, title, color) {
  if (!chrome.action) return;
  try {
    await Promise.all([
      chrome.action.setBadgeText({ text }),
      chrome.action.setBadgeBackgroundColor({ color: color || "#b92433" }),
      chrome.action.setTitle({ title: title || "HTU Bridge" }),
    ]);
  } catch (e) {
    // Badge feedback is helpful, never a reason to lose a course update.
  }
}

function badgeFor(crawl) {
  if (!crawl) return { text: "", title: "HTU Bridge", color: "#b92433" };
  if (crawl.status === "running") {
    const done = Math.max(0, Number(crawl.done) || 0);
    const total = Math.max(0, Number(crawl.total) || 0);
    const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
    const detail = total ? done + "/" + total : "starting";
    return {
      text: pct + "%",
      title: "HTU Bridge: crawling " + detail + (crawl.current ? " — " + crawl.current : ""),
      color: "#b92433",
    };
  }
  if (crawl.status === "transcribing") {
    const tr = crawl.tr || {};
    const done = Math.max(0, Number(tr.done) || 0);
    const total = Math.max(0, Number(tr.total) || 0);
    const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
    return {
      text: pct + "%",
      title: "HTU Bridge: transcribing " + (total ? done + "/" + total : "…"),
      color: "#dc2d59",
    };
  }
  if (crawl.status === "error") {
    return { text: "!", title: "HTU Bridge: crawl needs attention — open the popup", color: "#b91c1c" };
  }
  return { text: "", title: "HTU Bridge", color: "#b92433" };
}

function save(crawl) {
  crawl.updatedAt = new Date().toISOString();
  const run = saveChain.then(async () => {
    await chrome.storage.local.set({ [keyFor(crawl.courseId)]: crawl });
    const badge = badgeFor(crawl);
    await setBadge(badge.text, badge.title, badge.color);
    return crawl;
  });
  saveChain = run.catch(() => {});
  return run;
}

async function clearBadge() {
  await setBadge("", "HTU Bridge", "#b92433");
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
async function packText(courseCode) {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  const base = await Promise.all(["packs/htu-core.md", "packs/pearson-criteria.md"].map(readText));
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
    if (rec && rec.text) out[v.id] = rec;
  });
  return out;
}

async function buildBundle(crawl) {
  const videos = HTTranscripts.collect(crawl.pages);
  const transcripts = await readTranscripts(videos);
  const markdown = HTBundle.bundleMarkdown(crawl, { pack: await packText(HTBundle.courseCode(crawl.courseTitle || "")), transcripts });
  const record = {
    courseId: String(crawl.courseId),
    builtAt: new Date().toISOString(),
    pages: (crawl.pages || []).length,
    transcripts: Object.keys(transcripts).length,
    size: markdown.length,
    markdown,
  };
  await chrome.storage.local.set({ [bundleKeyFor(crawl.courseId)]: record });
  crawl.transcriptCount = record.transcripts;
  crawl.bundle = { builtAt: record.builtAt, size: record.size, transcripts: record.transcripts };
  delete crawl.bundleError;
  return record;
}

// --- Native transcript host ------------------------------------------------
// One long-lived port per transcription pass so the Whisper model loads once.
function openSession() {
  let port = null;
  let seq = 0;
  const waiters = new Map();
  const stages = new Map();

  function failAll(message) {
    waiters.forEach((w) => w.reject(new Error(message)));
    waiters.clear();
    stages.clear();
  }

  function connect() {
    if (port) return port;
    port = chrome.runtime.connectNative(HOST);
    port.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === "stage") {
        const cb = stages.get(msg.id);
        if (cb) cb(msg.stage);
        return;
      }
      const waiter = waiters.get(msg.id);
      if (!waiter) return;
      waiters.delete(msg.id);
      stages.delete(msg.id);
      if (msg.ok) waiter.resolve(msg);
      else waiter.reject(new Error(msg.error || "transcription failed"));
    });
    port.onDisconnect.addListener((p) => {
      const err = (p && p.error) || chrome.runtime.lastError; // Firefox: port.error
      port = null;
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

let activeSession = null;
let transcribingCourse = "";
let transcribeCancelled = false;
let transcriptionQueue = [];

// Process the next queued course's transcription. Only one course transcribes
// at a time; the rest wait in the queue so no course is silently skipped.
async function processTranscriptionQueue() {
  if (transcribingCourse) return;
  const next = transcriptionQueue.shift();
  if (!next) return;
  // Re-read so a queued course picks up pages saved after it was queued.
  const fresh = (await readCrawl(String(next.courseId))) || next;
  await transcribeCourse(fresh);
}

// Queue a course for transcription unless it is already running or queued.
function queueTranscription(crawl) {
  if (!crawl || !(crawl.pages || []).length) return false;
  const id = String(crawl.courseId);
  if (transcribingCourse === id || transcriptionQueue.some((c) => String(c.courseId) === id)) return false;
  transcriptionQueue.push(crawl);
  processTranscriptionQueue();
  return true;
}

async function missingTranscripts(crawl) {
  const videos = HTTranscripts.collect((crawl && crawl.pages) || []);
  if (!videos.length) return 0;
  const have = await readTranscripts(videos);
  return videos.filter((v) => !have[v.id]).length;
}

// The helper itself is unusable (not installed, crashed, wrong ID): stop the
// pass. Anything else is about one video, so skip it and keep going.
function isFatalHostError(message) {
  return /native|host (has )?exited|disconnected|not found|forbidden|access.*denied|cancelled/i.test(message || "");
}

function stageLabel(stage) {
  if (stage === "captions") return "checking captions";
  if (stage === "download") return "downloading audio";
  if (stage === "transcribe") return "transcribing";
  return "";
}

async function transcribeCourse(crawl) {
  transcribingCourse = String(crawl.courseId);
  transcribeCancelled = false;

  try {
    const videos = HTTranscripts.collect(crawl.pages);
    const existing = await readTranscripts(videos);
    const pending = videos.filter((v) => !existing[v.id]);
    if (!pending.length) {
      crawl.status = "done";
      await buildBundle(crawl);
      return save(crawl);
    }

    crawl.status = "transcribing";
    crawl.tr = { done: 0, total: pending.length, current: "" };
    crawl.transcribeAt = new Date().toISOString();
    delete crawl.transcribeError;
    delete crawl.transcribeNote;
    await save(crawl);

    activeSession = openSession();
    let failed = 0;
    let lastError = "";
    for (let i = 0; i < pending.length; i++) {
      if (transcribeCancelled) break;
      const video = pending[i];
      crawl.tr = { done: i, total: pending.length, current: video.title };
      await save(crawl);
      try {
        const res = await activeSession.request(
          { cmd: "transcript", video: { id: video.id, hash: video.hash, title: video.title } },
          (stage) => {
            crawl.tr.current = stageLabel(stage) + " — " + video.title;
            save(crawl);
          }
        );
        await chrome.storage.local.set({
          [txKeyFor(video.id)]: {
            id: video.id,
            title: video.title,
            text: res.text,
            source: res.source || "",
            at: new Date().toISOString(),
          },
        });
        crawl.tr.done = i + 1;
        await save(crawl);
      } catch (e) {
        if (transcribeCancelled) break;
        console.error("transcribe failed for video " + video.id + ":", e);
        lastError = (e && e.message) || "transcription failed";
        if (isFatalHostError(lastError)) {
          crawl.transcribeError = lastError;
          break; // helper missing or broken: the bundle keeps the links
        }
        failed += 1; // one bad video: skip it, transcribe the rest
        crawl.tr.done = i + 1;
      }
    }
    if (failed && !crawl.transcribeError) {
      crawl.transcribeNote = failed + " video(s) could not be transcribed (" + lastError + ").";
    }

    const done = await readTranscripts(videos);
    crawl.transcriptCount = Object.keys(done).length;
    crawl.status = "done";
    crawl.tr = { done: crawl.transcriptCount, total: videos.length, current: "" };
    if (transcribeCancelled) crawl.transcribeNote = "Stopped by you; re-crawl to finish the rest.";
    await buildBundle(crawl);
    return save(crawl);
  } finally {
    if (activeSession) {
      activeSession.close();
      activeSession = null;
    }
    transcribingCourse = "";
    await processTranscriptionQueue();
  }
}

async function cancelTranscription(crawl) {
  transcribeCancelled = true;
  if (activeSession) {
    activeSession.close();
    activeSession = null;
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
  crawl.status = "done";
  crawl.tr = { done: 0, total: 0, current: "" };
  await buildBundle(crawl);
  return save(crawl);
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
      await chrome.storage.local.remove([keyFor(courseId), bundleKeyFor(courseId)]);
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
      await chrome.storage.local.remove(bundleKeyFor(courseId));
      return save(next);
    }
    case "crawlPage": {
      if (!crawl) crawl = blankCrawl(courseId);
      const page = msg.page || {};
      const url = page.source_url || "";
      if (!url || !crawl.pages.some((p) => p && p.source_url === url)) crawl.pages.push(page);
      if (page.type === "course_home" && page.title && !crawl.courseTitle) crawl.courseTitle = page.title;
      crawl.status = "running";
      crawl.error = "";
      return save(crawl);
    }
    case "crawlProgress": {
      if (!crawl) crawl = blankCrawl(courseId);
      crawl.done = msg.done || 0;
      crawl.total = msg.total || 0;
      crawl.current = msg.current || "";
      crawl.status = "running";
      return save(crawl);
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
      crawl = await save(crawl);

      // Build the unified bundle as soon as the course is captured (also for
      // cancelled crawls, so partial notes are still usable).
      if (crawl.status !== "error" && (crawl.pages || []).length) {
        try {
          await buildBundle(crawl);
          await save(crawl);
        } catch (e) {
          crawl.bundleError = (e && e.message) || String(e);
          await save(crawl);
        }
      }
      // A finished course gets the local transcript pass. It's queued so each
      // course gets its own transcription instead of being silently skipped
      // when another course is already being transcribed. crawlDone returns
      // immediately; the queue processor runs transcription in the background.
      if (crawl.status === "done" && (crawl.pages || []).length) {
        try {
          const auto = await autoConfig();
          if (auto.transcribe !== false) queueTranscription(crawl);
        } catch (e) {
          console.error("transcription config check failed:", e);
        }
      }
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
    if (!approved) throw new Error("MCP bridge not approved. Enable it in HTU Bridge options.");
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
            updatedAt: v.updatedAt || "",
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

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg.action !== "string") return;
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
  // Firefox only: the crawl hands files here because pdf.js can't run in its
  // content scripts. Runs beside the crawl queue so it never blocks it.
  if (msg.action === "fileExtract") {
    const isPdf = msg.kind === "pdf";
    if (isPdf && !globalThis.HTPdf) { sendResponse({ error: "PDF reader not available here" }); return; }
    (isPdf ? HTPdf.extractPdf(msg.bytes) : HTFiles.extractFile(msg.bytes, msg.kind))
      .then((r) => sendResponse({ markdown: r.markdown, pages: r.pages, pageCount: r.pageCount, truncated: r.truncated, thinPages: r.thinPages }))
      .catch((e) => sendResponse({ error: e && e.message ? e.message : String(e) }));
    return true;
  }
  const isCrawl = msg.action.startsWith("crawl") || msg.action === "bundleGet" ||
    msg.action === "bundleRebuild" || msg.action === "transcribeStart" ||
    msg.action === "transcribeAll" || msg.action.startsWith("mcp");
  if (!isCrawl) return;
  enqueue(msg)
    .then(sendResponse)
    .catch((e) => sendResponse({ error: e && e.message ? e.message : String(e) }));
  return true; // async response
});

chrome.runtime.onInstalled.addListener((details) => {
  // First install only (not updates): ask the setup questions.
  if (details && details.reason === "install") {
    try { chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html") }); } catch (e) { /* no tabs API in tests */ }
  }
  chrome.storage.sync.get("profile", (d) => {
    if (!d.profile) chrome.storage.sync.set({ profile: { major: "", courses: "", language: "English" } });
  });
  chrome.storage.local.get(mcpKey, (d) => {
    if (d[mcpKey] === undefined) chrome.storage.local.set({ [mcpKey]: false });
  });
});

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
