// The Teams capture as the student sees it: one state, one percent, the card on
// the page, the toolbar badge, stop and continue. Runs the real teams.js in jsdom
// with a fake chrome and a fake SharePoint frame.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { CFG, ROOT } = require("./helpers");

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const SCRIPTS = ["extension/lib/progress.js", "extension/lib/pagebar.js", "extension/lib/html2md.js", "extension/lib/auto-rule.js", "extension/content/teams.js"];
const KEY = "bps|general";
const plain = (v) => JSON.parse(JSON.stringify(v));

function open(opts) {
  const o = Object.assign({ store: {}, sharedTab: true, frame: "done", cfgEdit: null }, opts || {});
  const cfg = plain(CFG);
  cfg.teams.scroll = { delay_ms: 0, max_steps: 3 };
  cfg.teams.sharepoint.poll_ms = 15;
  cfg.teams.sharepoint.frame_wait_ms = 400;
  if (o.cfgEdit) o.cfgEdit(cfg);
  const store = o.store;
  store["auto-update:config"] = { config: cfg };
  const badges = [];
  const videoCalls = [];
  const handlers = [];
  const listeners = [];
  const dom = new JSDOM('<html><head><title>Teams and Channels | BPS | General | Microsoft Teams</title></head><body>' +
    (o.sharedTab ? '<div data-tid="tab-item-shared">Shared</div><div data-tid="tab-item-com.microsoft.channeltabs.posts">Posts</div>' : "") + "</body></html>",
    { url: "https://teams.cloud.microsoft/v2/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  const getAll = (keys) => {
    if (keys == null) return Object.assign({}, store);
    const out = {};
    [].concat(keys).forEach((k) => { if (k in store) out[k] = store[k]; });
    return out;
  };
  w.chrome = {
    runtime: {
      getManifest: () => ({ version: "9.9.9" }),
      sendMessage: async (m) => {
        if (m.action === "teamsBadge") badges.push(m);
        if (m.action === "teamsVideo") { videoCalls.push(m); return o.videoReply ? o.videoReply(m) : { ok: true, lines: [], note: "" }; }
        return { ok: true };
      },
      onMessage: { addListener: (fn) => handlers.push(fn) },
    },
    storage: {
      local: {
        get: async (k) => plain(getAll(k)),
        set: async (obj) => {
          const changes = {};
          Object.keys(obj).forEach((k) => { changes[k] = { newValue: plain(obj[k]) }; store[k] = plain(obj[k]); });
          listeners.forEach((fn) => fn(changes, "local"));
        },
      },
      onChanged: { addListener: (fn) => listeners.push(fn) },
    },
  };
  SCRIPTS.forEach((f) => w.eval(read(f)));
  // The student presses Start as soon as the card offers it (press: false to watch without).
  if (o.press !== false) {
    const stopAt = Date.now() + 1000;
    const press = () => {
      const b = w.document.querySelector("#courselens-progress .go");
      if (b && b.textContent === "Start") return b.click();
      if (Date.now() < stopAt) setTimeout(press, 10);
    };
    press();
  }
  // The fake SharePoint frame: when the Shared tab is clicked it reports like the real one.
  const tab = w.document.querySelector('[data-tid="tab-item-shared"]');
  const posts = w.document.querySelector('[data-tid="tab-item-com.microsoft.channeltabs.posts"]');
  const clicks = [];
  if (posts) posts.addEventListener("click", () => clicks.push("posts"));
  if (tab) tab.addEventListener("click", async () => {
    clicks.push("shared");
    if (o.frame === "none") return;
    const goAt = store["teamgo:" + KEY];
    const base = { team: "BPS", channel: "General", goAt, startedAt: new Date().toISOString() };
    const put = (more) => w.chrome.storage.local.set({ ["teamdocs:" + KEY]: Object.assign({}, base, more, { updatedAt: new Date().toISOString() }) });
    await put({ status: "running", phase: "list", found: 3, files: 3 });
    await new Promise((r) => setTimeout(r, 40));
    await put({ status: "running", phase: "read", done: 3, total: 6, files: 6, readStartedAt: Date.now() - 6000 });
    await new Promise((r) => setTimeout(r, 60));
    if (o.frame === "hang") return;
    await put({ status: o.frame === "error" ? "error" : "done", phase: "end", files: 6, error: o.frame === "error" ? "HTTP 403" : "" });
  });
  const send = (msg) => new Promise((resolve) => { handlers.forEach((fn) => fn(msg, {}, resolve)); });
  return { w, store, badges, clicks, send, videoCalls };
}

async function until(fn, ms) {
  const end = Date.now() + (ms || 4000);
  while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 10)); }
  throw new Error("timed out waiting");
}
const state = (t) => t.store["teamcrawl:" + KEY];
const finished = (t) => until(() => state(t) && state(t).status !== "running" && state(t));

test("opening a team reads nothing until Start; then it ends at 100 % with files counted", async () => {
  const t = open();
  const seen = [];
  const watch = setInterval(() => { const s = state(t); if (s && (!seen.length || seen[seen.length - 1] !== s.percent + s.status)) seen.push(s.percent + s.status); }, 5);
  const s = await finished(t);
  clearInterval(watch);
  assert.equal(s.status, "done");
  assert.equal(s.percent, 100);
  assert.equal(s.files, 6);
  assert.equal(s.extVersion, "9.9.9");
  assert.deepEqual(t.clicks, ["shared", "posts"], "opens the Shared tab, then returns to Posts");
  // The percent never goes backwards while running.
  const pcts = seen.filter((x) => /running$/.test(x)).map((x) => parseInt(x, 10));
  assert.ok(pcts.length >= 2);
  assert.deepEqual(pcts, pcts.slice().sort((a, b) => a - b));
  assert.ok(pcts.every((p) => p <= 99));
  // Reading files has an exact count and a time left.
  assert.ok(seen.some((x) => /running$/.test(x) && parseInt(x, 10) >= 45), "file reading is in the 45-100 range");
  // The toolbar badge got the same percent and cleared at the end.
  const running = t.badges.filter((b) => b.status === "running");
  assert.ok(running.length >= 2 && running.every((b) => b.team === "BPS"));
  assert.equal(t.badges[t.badges.length - 1].status, "done");
  // The card on the page shows the finished state.
  const card = t.w.document.getElementById("courselens-progress");
  assert.ok(card);
  assert.match(card.textContent, /Team ready/);
  assert.match(card.textContent, /100%/);
});

test("without a press the card only offers Start: no tab is clicked and nothing is saved", async () => {
  const t = open({ press: false });
  await until(() => t.w.document.querySelector("#courselens-progress .go"));
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(t.w.document.querySelector("#courselens-progress .go").textContent, "Start");
  assert.deepEqual(t.clicks, []);
  assert.equal(state(t), undefined);
});

test("the Stop button on the card stops the capture and offers Continue", async () => {
  const t = open({ frame: "hang" });
  await until(() => state(t) && state(t).phase === "read");
  t.w.document.querySelector("#courselens-progress .go").click();
  const s = await finished(t);
  assert.equal(s.status, "cancelled");
  await until(() => t.w.document.querySelector("#courselens-progress .go").textContent === "Continue");
});

test("the card shows the file count and time left while files are read", async () => {
  const t = open({ frame: "hang" });
  const text = await until(() => {
    const c = t.w.document.getElementById("courselens-progress");
    return c && /File 4 of 6, about/.test(c.textContent) && c.textContent;
  });
  assert.match(text, /CourseLens is reading/);
  assert.match(text, /%/);
  await t.send({ action: "teamsCancel" });
});

test("stopping mid-way keeps what was read and says stopped", async () => {
  const t = open({ frame: "hang" });
  await until(() => state(t) && state(t).phase === "read");
  const reply = await t.send({ action: "teamsCancel" });
  assert.equal(reply.ok, true);
  const s = await finished(t);
  assert.equal(s.status, "cancelled");
  assert.ok(s.percent < 100);
  assert.match(t.w.document.getElementById("courselens-progress").textContent, /Capture stopped/);
  assert.ok(t.store["teamcancel:" + KEY], "the SharePoint frame is told to stop too");
  assert.equal(t.badges[t.badges.length - 1].status, "cancelled");
});

test("a capture left 'running' by a closed tab is offered again; a fresh finished one does not", async () => {
  const old = { team: "BPS", channel: "General", status: "running", startedAt: "2026-01-01T00:00:00Z", updatedAt: new Date(Date.now() - 10 * 60000).toISOString(), extVersion: "9.9.9" };
  const t = open({ store: { ["teamcrawl:" + KEY]: old } });
  const s = await finished(t);
  assert.equal(s.status, "done");

  const fresh = Object.assign({}, old, { status: "done", percent: 100, posts: 5, files: 2, updatedAt: new Date().toISOString() });
  const u = open({ store: { ["teamcrawl:" + KEY]: fresh } });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(state(u).updatedAt, fresh.updatedAt, "nothing was rewritten");
  assert.deepEqual(u.clicks, []);
  assert.equal(u.badges.length, 0);
});

test("a cancelled capture is not started again by itself, but Continue starts it", async () => {
  const cancelled = { team: "BPS", channel: "General", status: "cancelled", startedAt: "2026-01-01T00:00:00Z", updatedAt: new Date().toISOString(), extVersion: "9.9.9", posts: 4 };
  const t = open({ store: { ["teamcrawl:" + KEY]: cancelled } });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(state(t).status, "cancelled");
  const st = await t.send({ action: "teamsStatus" });
  assert.equal(st.ok, true);
  assert.equal(st.key, "teamcrawl:" + KEY);
  assert.equal(st.state.status, "cancelled");
  const go = await t.send({ action: "teamsStart" });
  assert.equal(go.ok, true);
  const s = await until(() => state(t).status === "done" && state(t));
  assert.equal(s.percent, 100);
});

test("a Shared tab that never loads, or a frame error, does not fail the capture", async () => {
  const none = open({ frame: "none" });
  const a = await finished(none);
  assert.equal(a.status, "done");
  assert.match(a.filesNote, /Shared tab did not load/);

  const err = open({ frame: "error" });
  const b = await finished(err);
  assert.equal(b.status, "done");
  assert.match(b.filesNote, /Files could not be read: HTTP 403/);

  const missing = open({ sharedTab: false });
  const c = await finished(missing);
  assert.match(c.filesNote, /Shared tab was not found/);
});

test("teamsCancel in a tab with nothing running clears a leftover 'running' state", async () => {
  const old = { team: "BPS", channel: "General", status: "running", startedAt: "2026-01-01T00:00:00Z", updatedAt: new Date().toISOString(), extVersion: "other" };
  // Different version: auto-start would run, so pre-set the guard by cancelling at once.
  const t = open({ store: { ["teamcrawl:" + KEY]: old }, cfgEdit: (c) => { c.teams.auto.crawl_on_team_open = false; } });
  await new Promise((r) => setTimeout(r, 60));
  await t.send({ action: "teamsCancel" });
  await until(() => state(t).status === "cancelled");
  assert.equal(t.badges[t.badges.length - 1].status, "cancelled");
});

test("no lag: a finished team is checked once per visit, not on every page redraw", async () => {
  const fresh = { team: "BPS", channel: "General", status: "done", startedAt: "2026-01-01T00:00:00Z", updatedAt: new Date().toISOString(), extVersion: "9.9.9", posts: 5, files: 2 };
  const t = open({ store: { ["teamcrawl:" + KEY]: fresh } });
  await new Promise((r) => setTimeout(r, 100));
  let reads = 0;
  const get = t.w.chrome.storage.local.get;
  t.w.chrome.storage.local.get = async (k) => { reads++; return get(k); };
  // Teams redraws all the time: 300 changes in a burst.
  for (let i = 0; i < 300; i++) t.w.document.body.appendChild(t.w.document.createElement("div"));
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(reads, 0, "no storage reads while the page just redraws");
  assert.deepEqual(t.clicks, []);
});

test("a frame that goes silent (stuck on a huge file) does not freeze the capture: it is given up on, partial files are kept", async () => {
  const t = open({ frame: "hang", cfgEdit: (c) => { c.teams.sharepoint.stall_ms = 150; } });
  t.store["teamdocs:" + KEY] = undefined;
  const s = await finished(t);
  assert.equal(s.status, "done");
  assert.match(s.filesNote, /File reading stopped answering/);
  assert.deepEqual(t.clicks, ["shared", "posts"], "returns to the Posts tab");
  assert.ok(t.store["teamcancel:" + KEY], "the frame is told to stop if it wakes up");
  assert.equal(s.percent, 100);
});

// --- Recordings shared in posts: their transcript is read during the capture -----
const REC_URL = "https://hatuniversity-my.sharepoint.com/:v:/g/personal/x_htu_edu_jo/abc?e=1";
const withRecording = () => ({
  "teams:bps|general": { team: "BPS", channel: "General", url: "https://teams.cloud.microsoft/", posts: [
    { id: "1", author: "Lecturer", time: "t", text: "Recording below", card: "", replies: [], attachments: ["Lecture.mp4"], files: [{ name: "Lecture.mp4", url: REC_URL, where: "personal > lecturer", video: true }] }] },
});

test("a recording in a post gets its transcript during the capture, and the percent never goes back", async () => {
  const t = open({ store: withRecording(), videoReply: async () => ({ ok: true, lines: ["[0:09] hello", "[0:40] OSPF"], note: "" }) });
  const seen = [];
  const watch = setInterval(() => { const s = state(t); if (s && s.status === "running") seen.push(s.percent); }, 3);
  const s = await finished(t);
  clearInterval(watch);
  assert.equal(s.status, "done");
  assert.equal(t.videoCalls.length, 1);
  assert.equal(t.videoCalls[0].url, REC_URL);
  const rec = t.store["teamvideo:bps|general"]["Lecture.mp4"];
  assert.deepEqual(plain(rec.lines), ["[0:09] hello", "[0:40] OSPF"]);
  assert.deepEqual(seen, seen.slice().sort((a, b) => a - b), "percent only goes up");
  // The study file carries it.
  const md = (await t.send({ action: "teamsMarkdown" })).md;
  assert.match(md, /transcripts: 1/);
  assert.match(md, /\[0:40\] OSPF/);
  assert.doesNotMatch(md, /sharepoint\.com\/:v:/);
});

test("a recording that cannot be opened does not stop the capture; the reason is kept", async () => {
  const t = open({ store: withRecording(), videoReply: async () => ({ ok: false, error: "The recording asked you to sign in first." }) });
  const s = await finished(t);
  assert.equal(s.status, "done");
  assert.equal(t.store["teamvideo:bps|general"]["Lecture.mp4"].error, "The recording asked you to sign in first.");
  const md = (await t.send({ action: "teamsMarkdown" })).md;
  assert.match(md, /not transcribed: The recording asked you to sign in first\./);
});

test("a recording already transcribed is not opened again", async () => {
  const store = withRecording();
  store["teamvideo:bps|general"] = { "Lecture.mp4": { lines: ["[0:01] kept"], note: "", at: "2026-12-01T00:00:00Z" } };
  const t = open({ store, videoReply: async () => ({ ok: true, lines: ["[0:01] new"], note: "" }) });
  await finished(t);
  assert.equal(t.videoCalls.length, 0);
  assert.deepEqual(plain(t.store["teamvideo:bps|general"]["Lecture.mp4"].lines), ["[0:01] kept"]);
});

test("without the recording site in the settings, no recording is opened", async () => {
  const t = open({ store: withRecording(), cfgEdit: (c) => { c.teams.video_hosts = []; } });
  await finished(t);
  assert.equal(t.videoCalls.length, 0);
});

test("Stop during the last recording does not open the Shared tab afterwards", async () => {
  let t;
  t = open({ store: withRecording(), videoReply: async () => { await t.send({ action: "teamsCancel" }); return { ok: true, lines: ["[0:01] a"], note: "" }; } });
  const s = await finished(t);
  assert.equal(s.status, "cancelled");
  assert.deepEqual(t.clicks, []);
});
