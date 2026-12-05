// Service worker: owns crawl state + the transcript pass.
// Fetching course pages stays in the content script (student's page session);
// transcripts come from a local native host (yt-dlp + Whisper) - no cloud, no keys.
importScripts("lib/bundle.js", "lib/transcripts.js");

const HOST = "com.htu.bridge.transcriber";
const keyFor = (courseId) => "crawl:" + courseId;
const bundleKeyFor = (courseId) => "bundle:" + courseId;
const txKeyFor = (videoId) => "tx:" + videoId;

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
function save(crawl) {
  crawl.updatedAt = new Date().toISOString();
  const run = saveChain.then(() => chrome.storage.local.set({ [keyFor(crawl.courseId)]: crawl }));
  saveChain = run.catch(() => {});
  return run.then(() => crawl);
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
async function packText() {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  const base = await Promise.all(["packs/htu-core.md", "packs/pearson-criteria.md"].map(readText));
  const codes = String(profile.courses || "").split(",").map((c) => c.trim().toLowerCase()).filter(Boolean);
  const courses = await Promise.all(codes.map((c) => readText("packs/courses/" + c + ".md")));
  return HTBundle.packMarkdown(base.concat(courses), profile);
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
  const markdown = HTBundle.bundleMarkdown(crawl, { pack: await packText(), transcripts });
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
    port.onDisconnect.addListener(() => {
      const err = chrome.runtime.lastError;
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

function stageLabel(stage) {
  if (stage === "captions") return "checking captions";
  if (stage === "download") return "downloading audio";
  if (stage === "transcribe") return "transcribing";
  return "";
}

async function transcribeCourse(crawl) {
  if (transcribingCourse) return crawl;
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
    delete crawl.transcribeError;
    await save(crawl);

    activeSession = openSession();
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
        crawl.transcribeError = (e && e.message) || "transcription failed";
        break; // helper missing or broken: keep going with links, do not stall the course
      }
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
    if (courseId) await chrome.storage.local.remove([keyFor(courseId), bundleKeyFor(courseId)]);
    return { ok: true };
  }
  if (msg.action === "transcribeCancel") {
    return cancelTranscription(await readCrawl(courseId));
  }
  if (msg.action === "bundleRebuild") {
    return rebuild(await readCrawl(courseId));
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
      // A finished course gets the local transcript pass, outside the message
      // queue so crawl state messages never block on Whisper.
      if (crawl.status === "done" && (crawl.pages || []).length) {
        autoConfig()
          .then((auto) => (auto.transcribe === false ? null : transcribeCourse(crawl)))
          .catch(() => {});
      }
      return crawl;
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
  if (!msg || typeof msg.action !== "string") return;
  const isCrawl = msg.action.startsWith("crawl") || msg.action === "bundleGet" ||
    msg.action === "bundleRebuild" || msg.action === "transcribeCancel";
  if (!isCrawl) return;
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
