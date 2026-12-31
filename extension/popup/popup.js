const $ = (id) => document.getElementById(id);
const status = (t) => { $("s").textContent = t; hideNext(); };
// After a copy: one button that opens the student's AI chat, ready to paste.
const PASTE = navigator.platform && /Mac/i.test(navigator.platform) ? "⌘+V" : "Ctrl+V";
function hideNext() { const n = document.getElementById("next"); if (n) n.style.display = "none"; }
function copied(text) {
  $("s").textContent = text;
  const sites = current.ais.map((id) => window.HTAiSites && HTAiSites.byId(id)).filter(Boolean);
  const first = $("openai");
  first.textContent = sites.length > 1 ? "Open " + sites[0].name : sites.length ? "Open " + sites[0].name + " and paste (" + PASTE + ")"
    : current.ais.includes("other") ? "" : "Choose your AI chat (one time)";
  first.onclick = () => openAi(sites[0]);
  const rest = sites.slice(1).map((site) => Object.assign(document.createElement("button"), {
    className: "big extra", textContent: "Open " + site.name, onclick: () => openAi(site),
  }));
  $("next").replaceChildren(first, ...rest);
  $("next").style.display = first.textContent ? "" : "none";
}
function openAi(site) { chrome.tabs.create({ url: site ? site.url : chrome.runtime.getURL("setup/index.html#ai") }); }
// One consistent way to surface failures: what broke + what the student should do.
const fail = (e) => { if (e && e.friendly) return status("⚠ " + e.message); const ex = HTErrors.explain(e); status("⚠ " + ex.title + " — " + ex.fix); };
// A message already written for the student: shown as-is, not as "Unexpected error".
const userError = (m) => Object.assign(new Error(m), { friendly: true });
// Shown in the header and sent with feedback.
const VERSION = chrome.runtime.getManifest ? chrome.runtime.getManifest().version || "" : "";
$("ver").textContent = VERSION ? "v" + VERSION : "";
const COURSE_RE = /\/course\/view\.php\?(?:[^#]*&)?id=(\d+)/;

async function loadPack(path) {
  try { const r = await fetch(chrome.runtime.getURL(path)); return r.ok ? await r.text() : ""; } catch (e) { return ""; }
}
function section(title, lines) {
  if (!lines.length) return "";
  return "\n## " + title + "\n" + lines.map((l) => "- " + l).join("\n") + "\n";
}

// HTU's rules and Pearson criteria go only into HTU exports; any other
// university gets the neutral pack (no institution rules, no grading scheme).
async function packText(courseCode, siteUrl) {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  const base = await Promise.all(HTSite.packsFor(siteUrl).map(loadPack));
  // Only the course being exported: other courses' notes would mislead the AI.
  const code = String(courseCode || "").toLowerCase();
  const own = code ? await loadPack("packs/courses/" + code + ".md") : "";
  return HTBundle.packMarkdown(base.concat(own), Object.assign({}, profile, { courses: code }));
}

async function build(page, withPack) {
  let fm = "---\ntype: " + page.type + "\n";
  if (page.course) fm += "course: " + JSON.stringify(page.course) + "\n";
  if (page.section) fm += "section: " + JSON.stringify(page.section) + "\n";
  fm += "source_url: " + page.source_url + "\ncaptured_at: " + page.captured_at + "\n---\n";
  let out = fm;
  if (withPack) out += "\n<!-- CONTEXT PACK -->\n" + (await packText(page.course_code || HTBundle.courseCode(page.course || ""), page.source_url)).trim() + "\n";
  out += "\n<!-- CONTENT -->\n# " + page.title + "\n\n" + HTBundle.stripLinks(HTBundle.cleanMoodleNoise(page.markdown)) + "\n";
  out += section("Deadlines", page.deadlines || []);

  const videos = page.videos || [];
  const videoLinks = [];
  const videoIds = videos.map((v) => HTTranscripts.idFromUrl(v.url)).filter(Boolean);
  const stored = videoIds.length
    ? await chrome.storage.local.get(videoIds.map((id) => "tx:" + id))
    : {};

  videos.forEach((v) => {
    const id = HTTranscripts.idFromUrl(v.url);
    const rec = id ? stored["tx:" + id] : null;
    if (!rec || !rec.text) videoLinks.push("Video (no transcript yet): its words are not in this file.");
    if (rec && rec.text) {
      out += "\n#### Transcript — " + page.title + "\n\n";
      if (rec.source) out += "_Source: " + rec.source + "_\n\n";
      out += HTTranscripts.cleanText(rec.text) + "\n";
    }
  });
  out += section("Videos", videoLinks);
  out += section("Attachments", (page.attachments || []).filter((a) => !/\/assignsubmission_file\//.test(a.url)).map((a) => a.name + " (content not included)"));
  return out + "\n";
}

// A PDF opened from a resource has no content script; export what we can instead of failing.
function pdfPage(tab) {
  const name = decodeURIComponent((tab.url.split("/").pop() || "PDF resource").split("?")[0]);
  return {
    type: "resource",
    title: name,
    course: "",
    section: "",
    source_url: tab.url,
    captured_at: new Date().toISOString(),
    markdown: "> PDF resource. Open the link to read it; the extension does not extract PDF text yet.\n\n[Open PDF](" + tab.url + ")",
    videos: [],
    attachments: [{ name, url: tab.url }],
    deadlines: [],
  };
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || {};
}

async function getPage(tab) {
  tab = tab || (await activeTab());
  let page = null;
  try { page = await chrome.tabs.sendMessage(tab.id, { action: "extract" }); } catch (e) { page = null; }
  if (page && !page.error) return page;
  if (tab.url && /pluginfile\.php|\.pdf($|\?)/i.test(tab.url)) return pdfPage(tab);
  throw new Error(page && page.error ? page.error : "No response. Reload the page.");
}

function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type: type || "text/plain" }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function slug(s) {
  return (s || "course").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "course";
}

const run = (id, fn) => async () => exclusive(id, async () => {
  try { const md = await build(await getPage(), $("pack").checked); await fn(md); }
  catch (e) { fail(e); }
});

const copyPage = async (md) => {
  await navigator.clipboard.writeText(md);
  copied("Copied (" + md.length + " chars). Now paste it into your AI chat (" + PASTE + ").");
};
const savePage = async (md) => {
  download(md, "htu-page.md", "text/markdown");
  status("Downloaded");
};
$("copy").onclick = run("copy", copyPage);
$("dl").onclick = run("dl", savePage);

$("vid").onclick = () => exclusive("vid", async () => {
  try {
    const crawl = current.crawl;
    if (current.courseId && crawl && (crawl.pages || []).length) {
      const text = HTBundle.courseVideoList(crawl.pages);
      if (!text) return status("No videos in this course");
      download(text, "found_videos.txt");
      return status("Video list: " + text.trim().split("\n").length + " link(s)");
    }
    const page = await getPage();
    if (!page.videos || !page.videos.length) return status("No videos on this page");
    download(videoListText(page), "found_videos.txt");
    status("Video list: " + page.videos.length + " link(s)");
  } catch (e) { fail(e); }
});

// --- Course crawl ---------------------------------------------------------
const current = { ais: [], tab: null, courseId: "", crawl: null, bundle: null, missing: 0 };
const pending = new Set();
let crawlPending = false;
let crawlPendingLabel = "";
let crawlAttempt = 0;
let crawlNeedsReload = false;

function crawlStartTimedOut(attempt) {
  if (attempt !== crawlAttempt || !crawlPending) return;
  crawlAttempt += 1; // Ignore the late response from the stuck request.
  crawlPending = false;
  crawlPendingLabel = "";
  crawlNeedsReload = true;
  status("This course page did not answer. Reload it, then press Read course again.");
  renderCrawl();
}

function syncControls() {
  const c = current.crawl;
  const active = !!c && (c.status === "running" || c.status === "transcribing");
  const pages = c && c.pages ? c.pages.length : 0;
  $("copy").disabled = pending.has("copy");
  $("dl").disabled = pending.has("dl");
  $("vid").disabled = active || pending.has("vid");
  $("bundle").disabled = !current.courseId || active || !pages || pending.has("bundle");
  $("crawl").disabled = crawlPending;
  renderHero();
}

// --- Hero: one big button that does the right thing for this tab ----------
const HTU_RE = /^https:\/\/elearning\.htu\.edu\.jo\//;
// Universities the student added themselves (see the "Another university?" card).
let customSites = [];
async function loadSites() {
  try { const v = (await chrome.storage.local.get(HTSite.KEY))[HTSite.KEY]; customSites = Array.isArray(v) ? v : []; }
  catch (e) { customSites = []; }
}
const onCustomSite = (url) => !HTSite.isHtu(url) && HTSite.isKnown(url, customSites); // HTU's portal is not an eLearning site
// A student of another university (they added its address) sees nothing of HTU's,
// unless they are on an HTU page themselves.
const otherUni = () => customSites.some((s) => !HTSite.isHtu(s.origin));
// An eLearning of another university, recognised by its address, not added yet.
const newUni = (url) => (onCustomSite(url) ? "" : HTSite.detectUni(url));
const noHtu = (url) => (otherUni() && !HTSite.isHtu(url)) || !!newUni(url);
const isElearning = (url) => HTU_RE.test(url) || onCustomSite(url);
const plural = (v, word) => v + " " + word + (v === 1 ? "" : "s");

const SIS_RE = /^https:\/\/sis\.htu\.edu\.jo\//;

// Firefox lets the student switch site access off; without it the popup can't
// even see the tab's address, so ask for access first.
const HTU_ORIGINS = ["https://elearning.htu.edu.jo/*", "https://sis.htu.edu.jo/*"];
async function hasHtuAccess() {
  try { return !chrome.permissions || !chrome.permissions.contains || (await chrome.permissions.contains({ origins: HTU_ORIGINS })); }
  catch (e) { return true; }
}

// Microsoft Teams and its SharePoint file frames: optional sites, asked for only
// when the student turns Teams on (the list lives in the manifest).
const TEAMS_RE = /^https:\/\/teams\.(microsoft\.com|cloud\.microsoft)\//;
const TEAMS_ORIGINS = (() => {
  const m = (chrome.runtime.getManifest && chrome.runtime.getManifest()) || {};
  return [].concat(m.host_permissions || [], m.optional_host_permissions || []).filter((o) => /^https:\/\/(teams\.|[^\/]*sharepoint\.com)/.test(o));
})();
async function hasTeamsAccess() {
  try { return !!TEAMS_ORIGINS.length && !!chrome.permissions && (await chrome.permissions.contains({ origins: TEAMS_ORIGINS })); }
  catch (e) { return false; }
}

// "running" with no news for minutes means nothing is capturing any more.
const isStale = (c) => !!c && c.status === "running" && !!Date.parse(c.updatedAt || "") && Date.now() - Date.parse(c.updatedAt) > 3 * 60 * 1000;

function heroState() {
  if (current.needsAccess && !otherUni() && !newUni((current.tab && current.tab.url) || "")) {
    return { title: "Allow access to HTU sites", sub: "Your browser turned off CourseLens's access to elearning.htu.edu.jo and sis.htu.edu.jo. It needs it to read your course pages (nothing else).", go: "Allow access", act: "grant" };
  }
  const url = (current.tab && current.tab.url) || "";
  if (SIS_RE.test(url) && /\/classes\.aspx/i.test(url)) {
    return { title: "Course search", sub: "Look up many course numbers at once and get every offered section as a .txt for your AI to build your timetable. Only searches; nothing is registered.", go: "Search many courses", act: "sisbatch", save: false, alt: "sis" };
  }
  if (SIS_RE.test(url)) {
    return { title: "Portal page", sub: "Copies what you see on this page (schedule, plan, marks, course list) for your AI. Read-only: nothing is clicked or submitted.", go: "Copy this page for AI", act: "sis" };
  }
  if (TEAMS_RE.test(url) && !noHtu(url)) {
    const s = current.teams && current.teams.state;
    if (teamsPending) return { title: "Starting…", sub: "Opening the team's channel and Shared tab.", go: "Starting…", disabled: true, pct: 0 };
    if (s && isStale(s)) {
      return { title: "Capture was interrupted", sub: "The Teams tab was closed or reloaded. Continue from where it stopped.", go: "Continue capture", act: "teamsrun" };
    }
    if (s && s.status === "running") {
      const pct = Math.max(0, Math.min(100, Number(s.percent) || 0));
      return { title: "Capturing team… " + pct + "%", sub: (s.detail || "Reading") + ". You can close this popup; it keeps going.", go: "Capturing… " + pct + "%", disabled: true, pct };
    }
    if (s && s.status === "error") {
      const ex = HTErrors.explain(s.error || "unknown error");
      return { title: "Capture stopped", sub: ex.title + " — " + ex.fix, go: "Try again", act: "teamsrun" };
    }
    const line = s ? plural(s.posts || 0, "post") + " · " + plural(s.files || 0, "file") + (s.filesNote ? ". " + s.filesNote : "") : "";
    if (!s) return { title: "Teams channel", sub: "Opening a team's channel starts the capture by itself (posts, files and assignment files). Read-only: nothing is posted or clicked.", go: "Copy Teams channel for AI", act: "teams", save: true };
    return { title: s.status === "cancelled" ? "Team partly captured" : "Team ready", sub: line, go: "Copy Teams channel for AI", act: "teams", save: true };
  }
  if (newUni(url)) {
    return { title: "Your university: " + HTSite.displayName(newUni(url)), sub: "Press the button, then Allow. CourseLens will read your courses here.", go: "Use CourseLens here", act: "adduni" };
  }
  if (!isElearning(url)) {
    if (customSites.length) return { title: "Open your eLearning", sub: "Sign in and open any course. CourseLens captures it for you automatically.", go: "Open eLearning", act: "open" };
    return { title: "Open your HTU eLearning", sub: "Sign in and open any course. CourseLens captures it for you automatically.", go: "Open eLearning", act: "open" };
  }
  if (!current.courseId) {
    return { title: "This page", sub: onCustomSite(url) ? "Copies it with study notes, ready to paste into your AI." : "Copies it with HTU/Pearson context, ready to paste into your AI.", go: "Copy page for AI", act: "page", save: true };
  }
  const c = current.crawl;
  const pages = c && c.pages ? c.pages.length : 0;
  const broken = c && c.transcribeError ? HTErrors.explain(c.transcribeError).title + "." : "";
  if (crawlNeedsReload) return { title: "Page needs a refresh", sub: "Reload the course page and CourseLens will start.", go: "Reload page", act: "crawl" };
  if (crawlPending) return { title: "Starting…", sub: crawlPendingLabel, go: "Starting…", disabled: true, pct: 0 };
  if (c && isStale(c)) {
    return { title: "Capture was interrupted", sub: "The course tab was closed or reloaded. Continue from where it stopped.", go: "Continue capture", act: "crawl" };
  }
  if (c && c.status === "running") {
    const pct = c.total ? Math.min(100, Math.round((c.done / c.total) * 100)) : 0;
    return {
      title: "Capturing course… " + pct + "%",
      sub: (c.total ? "Page " + c.done + " of " + c.total + ", " + HTProgress.label(HTProgress.secondsLeft(c.startedAt, c.done, c.total)) : "Listing activities") + ". You can close this popup; it keeps going." + (broken ? " Videos are not being read: " + broken : ""),
      go: "Capturing… " + pct + "%", disabled: true, pct,
    };
  }
  if (!pages) {
    if (c && c.status === "error") {
      const ex = HTErrors.explain(c.error || "unknown error");
      return { title: "Capture stopped", sub: ex.title + " — " + ex.fix, go: "Try again", act: "crawl" };
    }
    return { title: "Capture this course", sub: "Reads every lecture, file and video in this course. Takes a few minutes; you can close this popup.", go: "Capture course", act: "crawl" };
  }
  const stats = HTBundle.bundleStats(HTBundle.chosen(c).pages);
  const line = [plural(stats.pages, "page"), plural(stats.videos, "video"), plural(stats.deadlines, "deadline")].join(" · ");
  if (c.status === "transcribing") {
    // Videos and pictures together: the button opens when both are finished, or
    // earlier, and plainly labelled, when the wait is going to be long.
    const tr = c.tr || {};
    const lines = [tr.video, tr.pictures].filter((l) => l && l.total);
    const sum = (key) => (lines.length ? lines.reduce((n, l) => n + (l[key] || 0), 0) : tr[key] || 0);
    const done = sum("done");
    const total = sum("total");
    const pct = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
    const left = done ? HTProgress.secondsLeft(c.transcribeAt, done, total) : 0;
    const slow = HTProgress.slowNote(c);
    const got = HTProgress.gotText(c);
    const long = !!got && (!!slow || left > 10 * 60);
    const doing = !tr.stage && !done ? "Starting the video reader…" : tr.current || "Working on the next one…";
    return {
      title: "Reading videos · " + pct + "%" + (left ? ", " + HTProgress.label(left) : ""),
      sub: (got ? got + ". " : "") + (slow || doing) + " Keep the browser open." + (long ? " In a hurry? Copy what is ready now." : ""),
      go: long ? "Copy what's ready" : "Copy course for AI", act: "course", disabled: !long, save: long, pct,
    };
  }
  const partial = c.status !== "done";
  if (!partial && VERSION && c.extVersion !== VERSION) {
    return { title: "Course ready", sub: line + ". It gets the newest fixes by itself when you open the course page again.", go: "Copy course for AI", act: "course", save: true };
  }
  const gap = missingNote();
  if (gap) return { title: partial ? "Course partly captured" : "Pages ready, some words missing", sub: line + ". " + gap + (broken ? " " + broken : " Use the button below to try them again."), go: "Copy course for AI", act: "course", save: true };
  return { title: partial ? "Course partly captured" : "Course ready", sub: line, go: "Copy course for AI", act: "course", save: true };
}

const SITE_NAMES = { elearning: "eLearning", portal: "Portal", teams: "Teams" };
function renderSite(st) {
  const url = (current.tab && current.tab.url) || "";
  const site = isElearning(url) ? "elearning" : SIS_RE.test(url) ? "portal" : TEAMS_RE.test(url) && !noHtu(url) ? "teams" : newUni(url) ? "new" : "other";
  document.body.className = noHtu(url) ? site + " nohtu" : site;
  $("whereTitle").textContent = site === "other" ? (customSites.length ? "Open your eLearning site" : "Open one of your HTU sites") : "You are on " + (site === "new" ? HTSite.displayName(newUni(url)) : SITE_NAMES[site]);
  $("whereDetail").textContent = (site === "elearning" && current.courseId && current.crawl && current.crawl.courseTitle) || "";
  $("go").setAttribute("data-act", st.act || "");
  $("doors").style.display = st.act === "open" ? "" : "none";
}
function renderHero() {
  renderWeeks();
  const st = heroState();
  renderSite(st);
  $("heroTitle").textContent = st.title;
  $("heroSub").textContent = st.sub;
  // Any other website: copy it in one press.
  const web = /^https?:/.test((current.tab && current.tab.url) || "") && (st.act === "open" || st.act === "adduni");
  $("webcopy").style.display = web ? "" : "none";
  document.body.dataset.web = !web ? "" : st.act === "open" ? "1" : "adduni";
  if (web && st.act === "open") {
    $("heroSub").textContent = "Copy this page for your AI, or open a course to capture all of it.";
  }
  $("go").textContent = pending.has("go") ? "Copying…" : st.go;
  $("go").disabled = !!st.disabled || pending.has("go");
  $("save").style.display = st.save ? "" : "none";
  $("save").disabled = pending.has("save");
  $("heroBar").style.display = st.pct == null ? "none" : "";
  $("heroFill").style.width = (st.pct || 0) + "%";
  const c = current.crawl;
  $("heroHint").style.display = c && c.transcribeError ? "inline-block" : "none";
  if (c && c.transcribeError) $("heroHint").textContent = "Set up the video reader";
  const idle = c && c.status !== "running" && c.status !== "transcribing";
  const showTx = !!(st.act === "course" && idle && current.missing > 0);
  $("txgo").style.display = showTx ? "" : "none";
  $("txgo").disabled = pending.has("txgo");
  $("plan").style.display = current.planCourses > 0 ? "" : "none";
  $("plan").disabled = pending.has("plan");
  $("plan").textContent = pending.has("plan") ? "Building plan…"
    : "Copy semester plan (" + plural(current.planCourses || 0, "course") + ")";
  $("txgo").textContent = pending.has("txgo") ? "Starting transcripts…"
    : "Get the " + plural(current.missing, "missing video");
  $("plancard").style.display = st.act === "open" ? "none" : "";
}

// Said wherever the course is offered, so nobody copies it thinking it is whole.
// The one press that goes with each kind of problem.
const FIX_BUTTON = { retry: "Try again", setup: "Set up the video reader", reload: "Refresh the page" };
function fixVideo(action) {
  if (action === "setup") return chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#install") });
  if (action === "reload") return chrome.tabs.reload(current.tab.id);
  return exclusive("txgo", async () => {
    try { await startTranscripts(false); } catch (e) { fail(e); }
  });
}

// Why each missing video has no words, and what to do about it.
async function showVideoErrors(c, have) {
  const keys = HTTranscripts.collect(HTBundle.chosen(c).pages).filter((v) => !have[v.id]).map((v) => "txerr:" + v.id);
  const found = keys.length ? await chrome.storage.local.get(keys) : {};
  const rows = keys.map((k) => found[k]).filter(Boolean);
  const list = $("videoErrors");
  list.textContent = "";
  // One card per problem, however many videos share it.
  const groups = new Map();
  rows.forEach((r) => { if (!groups.has(r.title)) groups.set(r.title, []); groups.get(r.title).push(r); });
  groups.forEach((same) => {
    const r = same[0];
    const li = document.createElement("li");
    const b = document.createElement("b");
    const names = same.slice(0, 3).map((x) => x.name).join(", ") + (same.length > 3 ? " and " + (same.length - 3) + " more" : "");
    b.textContent = names + ": " + r.title + ". ";
    li.append(b);
    if (r.steps) {
      const ol = document.createElement("ol");
      r.steps.forEach((step) => ol.append(Object.assign(document.createElement("li"), { textContent: step })));
      li.append(ol);
    } else li.append(r.fix);
    if (FIX_BUTTON[r.action]) {
      const button = Object.assign(document.createElement("button"), { type: "button", textContent: FIX_BUTTON[r.action] });
      button.onclick = () => fixVideo(r.action);
      li.append(button);
    }
    list.append(li);
  });
  list.style.display = rows.length ? "" : "none";
}

function missingNote() {
  const videos = current.missing || 0;
  const pictures = current.crawl ? HTProgress.missing(current.crawl).pictures : 0;
  const parts = [videos && plural(videos, "video"), pictures && plural(pictures, "picture")].filter(Boolean);
  return parts.length ? "Not in it yet: the words of " + parts.join(" and ") + "." : "";
}

async function countMissing() {
  const c = current.crawl;
  if (!c || !(c.pages || []).length) { current.missing = 0; return 0; }
  const total = HTTranscripts.collect(HTBundle.chosen(c).pages).length;
  const have = await cachedTranscripts(c);
  current.missing = total - Object.keys(have).length;
  await showVideoErrors(c, have);
  return current.missing;
}

async function startTranscripts(quiet) {
  const r = await chrome.runtime.sendMessage({ action: "transcribeStart", courseId: current.courseId, manual: !quiet });
  if (quiet) return r;
  if (r && r.ok === false) fail(r.error);
  else if (r && r.queued) status("Starting the video reader. The progress shows above; you can close this popup.");
  else if (r && !r.missing) status("All videos already have transcripts.");
  return r;
}

// Which weeks go in the file and get their videos transcribed.
let weeksDrawn = "";
function renderWeeks() {
  const c = current.crawl;
  const weeks = c && (c.pages || []).length ? HTBundle.weeksOf(c) : [];
  $("weeks").style.display = weeks.length > 1 ? "" : "none";
  if (weeks.length < 2) return;
  const skip = new Set(c.skipWeeks || []);
  const on = weeks.filter((w) => !skip.has(w.title)).length;
  $("weeksTitle").textContent = on === weeks.length ? "Choose weeks (all " + weeks.length + " now)" : "Weeks: " + on + " of " + weeks.length + " chosen";
  const key = c.courseId + "|" + weeks.map((w) => w.title + (skip.has(w.title) ? "-" : "+")).join("|");
  if (key === weeksDrawn) return; // redrawing would lose the scroll position
  weeksDrawn = key;
  const list = $("weekList");
  list.textContent = "";
  weeks.forEach((w) => {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !skip.has(w.title);
    box.value = w.title;
    box.onchange = () => saveWeeks(Array.from(list.querySelectorAll("input")).filter((i) => !i.checked).map((i) => i.value));
    label.append(box, document.createTextNode(w.title));
    list.append(label);
  });
}
async function saveWeeks(skip) {
  try {
    const crawl = await chrome.runtime.sendMessage({ action: "crawlWeeks", courseId: current.courseId, skip });
    if (crawl && crawl.pages) current.crawl = crawl;
    else current.crawl.skipWeeks = skip;
    await countMissing();
    renderCrawl();
    syncControls();
  } catch (e) { fail(e); }
}
$("weeksAll").onclick = () => saveWeeks([]);
$("weeksNone").onclick = () => saveWeeks(HTBundle.weeksOf(current.crawl).map((w) => w.title));

$("txgo").onclick = () => exclusive("txgo", async () => {
  try { await startTranscripts(false); } catch (e) { fail(e); }
});

// Opening the popup retries a transcript pass that failed or never ran (for
// example the helper was installed after the crawl). Not after a manual stop.
const RETRY_AFTER_MS = 3 * 60 * 1000;
async function maybeAutoTranscribe() {
  const c = current.crawl;
  if (!c || (c.status !== "done" && c.status !== "cancelled")) return;
  if (c.transcribeNote && /Stopped by you/.test(c.transcribeNote)) return;
  if (!(await countMissing())) return;
  const last = Date.parse(c.transcribeAt || "") || 0;
  if (Date.now() - last < RETRY_AFTER_MS) return;
  try { await startTranscripts(true); } catch (e) { /* surfaced via crawl state */ }
}

// Course bundle text, always built fresh from the captured pages + cached
// transcripts (fast, local), so packs and format updates apply without a re-crawl.
async function courseMarkdown() {
  const c = current.crawl;
  const withPack = $("pack").checked;
  const stored = await storedBundle(current.courseId);
  const pack = withPack ? await packText(HTBundle.courseCode(c.courseTitle || ""), HTBundle.homeUrl(c)) : "";
  const keys = HTTranscripts.collect(c.pages).map((v) => "txerr:" + v.id);
  const errs = keys.length ? await chrome.storage.local.get(keys) : {};
  const videoErrors = {};
  Object.keys(errs).forEach((k) => { videoErrors[k.slice(6)] = errs[k]; });
  return { md: HTBundle.bundleMarkdown(Object.assign({}, c, { videoErrors }), { pack, transcripts: await cachedTranscripts(c), ocr: await cachedOcr(c) }), stored };
}

$("go").onclick = () => {
  const st = heroState();
  if (st.disabled) return;
  if (st.act === "adduni") return addUni(newUni(current.tab.url));
  if (st.act === "open") return chrome.tabs.create({ url: customSites.length && !HTU_RE.test((current.tab && current.tab.url) || "") ? customSites[0].origin + "/my/" : "https://elearning.htu.edu.jo/my/" });
  if (st.act === "grant") {
    // Must be called straight from the click for the browser to show its prompt.
    return chrome.permissions.request({ origins: HTU_ORIGINS })
      .then((ok) => { if (!ok) throw userError("Access was not allowed. CourseLens can't read HTU pages without it."); return refreshCourse(); })
      .catch(fail);
  }
  if (st.act === "crawl") return $("crawl").onclick();
  if (st.act === "page") return run("go", copyPage)();
  if (st.act === "sisbatch") return exclusive("go", async () => {
    try {
      let r;
      try { r = await chrome.tabs.sendMessage(current.tab.id, { action: "sisBatchOpen" }); }
      catch (e) { throw userError("Refresh the SIS page (F5) so CourseLens can load on it, then try again."); }
      if (!r || !r.ok) throw userError("Open SIS → Course search (Classes.aspx), refresh it, then try again.");
      status("The search box is open on the SIS page (bottom right). Paste your course numbers there.");
      window.close();
    } catch (e) { fail(e); }
  });
  if (st.act === "teamsrun") return startTeamsCapture();
  if (st.act === "teams") return exclusive("go", async () => {
    try {
      const r = await teamsMarkdown();
      await navigator.clipboard.writeText(r.md);
      const still = r.status === "running" ? " CourseLens is still reading this channel; copy again when it finishes for the full history." : "";
      copied("Copied " + r.posts + " posts and " + r.files + " files (" + humanSize(r.md.length) + "). Now paste it into your AI chat (" + PASTE + ")." + still);
    } catch (e) { fail(e); }
  });
  if (st.act === "sis") return exclusive("go", async () => {
    try {
      let r;
      try { r = await chrome.tabs.sendMessage(current.tab.id, { action: "sisMarkdown" }); }
      catch (e) { throw userError("Reload the SIS page (it was open before CourseLens was installed or updated), then try again."); }
      if (!r || r.error) throw userError((r && r.error) || "Reload the SIS page, then try again.");
      await navigator.clipboard.writeText(r.md);
      copied("Copied " + humanSize(r.md.length) + ". Now paste it into your AI chat (" + PASTE + ").");
    } catch (e) { fail(e); }
  });
  return exclusive("go", async () => {
    try {
      const { md } = await courseMarkdown();
      await countMissing(); // videos may have finished since the popup opened
      // Always the whole course in one press: parts left students with half of it.
      await navigator.clipboard.writeText(md);
      copied(wholeCopied(md));
    } catch (e) { fail(e); }
  });
};

// What the copy message says: how much, what is still missing, and what to do
// if the chat refuses a long paste.
const LONG_PASTE = 300000;
// "the whole course", or how many weeks the student chose.
function howMuch() {
  const c = current.crawl;
  const weeks = c ? HTBundle.weeksOf(c) : [];
  const skip = new Set((c && c.skipWeeks) || []);
  const on = weeks.filter((w) => !skip.has(w.title)).length;
  return on < weeks.length ? on + " of " + weeks.length + " weeks" : "the whole course";
}
function wholeCopied(md) {
  const gap = missingNote();
  return "Copied " + howMuch() + " (" + humanSize(md.length) + "). Paste it into your AI chat (" + PASTE + ")." +
    (md.length > LONG_PASTE ? " If your AI says it is too long, press Save as a file instead and attach the file." : "") +
    (gap ? " " + gap : "");
}

$("save").onclick = () => {
  const st = heroState();
  if (st.act === "page") return run("save", savePage)();
  if (st.act === "course") return $("bundle").onclick();
  if (st.act === "teams") return exclusive("save", async () => {
    try {
      const r = await teamsMarkdown();
      download(r.md, slug(r.team + "-" + r.channel) + "-teams.md", "text/markdown");
      status("Saved " + r.posts + " posts and " + r.files + " files.");
    } catch (e) { fail(e); }
  });
};

// --- Any website --------------------------------------------------------------
async function readPage() {
  const target = { tabId: current.tab.id };
  try {
    await chrome.scripting.executeScript({ target, files: ["lib/html2md.js", "content/page.js"] });
    const [hit] = await chrome.scripting.executeScript({ target, func: () => globalThis.HTPage.read() });
    return hit.result;
  } catch (e) {
    throw userError("Your browser does not let extensions read this page (browser pages, the add-on store and PDF files are closed to them).");
  }
}
$("webcopy").onclick = () => exclusive("webcopy", async () => {
  try {
    const page = await readPage();
    const video = await chrome.runtime.sendMessage({ action: "webVideo", url: page.url });
    let md = "# " + page.title + "\n\nSource: " + page.url + "\n\n" + page.markdown + "\n";
    let note = "";
    if (video && video.state === "done") md += "\n## What is said in the video\n\n" + video.text + "\n";
    if (video && video.state === "working") note = " The video's words are being made: press Copy this page again in a few minutes to get them.";
    if (video && video.state === "busy") note = " Another video is still being read: try this one when it is done.";
    if (video && video.state === "error") note = " The video's words are missing: " + video.title + ". " + video.fix;
    await navigator.clipboard.writeText(md);
    copied("Copied this page (" + humanSize(md.length) + "). Paste it into your AI chat (" + PASTE + ")." + note);
  } catch (e) { fail(e); }
});

// --- Microsoft Teams ----------------------------------------------------------
const TEAMS_FILES = ["vendor/pdfjs/pdf.min.js", "lib/pdf.js", "lib/office.js", "lib/filetext.js", "lib/progress.js", "lib/pagebar.js", "lib/html2md.js", "lib/auto-rule.js", "content/teams.js"];

// Ask the Teams tab for the channel. A tab opened before Teams was turned on
// has no reader yet: add it once (all frames, so the Shared tab is read too).
async function askTeams(msg) {
  const ask = () => chrome.tabs.sendMessage(current.tab.id, msg, { frameId: 0 });
  try { return await ask(); }
  catch (e) {
    try { await chrome.scripting.executeScript({ target: { tabId: current.tab.id, allFrames: true }, files: TEAMS_FILES }); }
    catch (e2) { throw userError("Reload the Teams page, then try again."); }
    await new Promise((res) => setTimeout(res, 500));
    try { return await ask(); } catch (e3) { throw userError("Reload the Teams page, then try again."); }
  }
}

// Same as every other copy: the HTU/Pearson context and the student's profile go
// right after the front-matter, when "Include HTU/Pearson context" is ticked.
async function withTeamsPack(md, team) {
  if (!$("pack").checked) return md;
  const pack = (await packText(HTBundle.courseCode(team || ""), "https://elearning.htu.edu.jo/")).trim(); // Teams is an HTU feature
  const head = /^---\n[\s\S]*?\n---\n/.exec(md);
  const at = head ? head[0].length : 0;
  return md.slice(0, at) + "\n<!-- CONTEXT PACK -->\n" + pack + "\n\n<!-- CONTENT -->" + md.slice(at);
}

async function teamsMarkdown() {
  const r = await askTeams({ action: "teamsMarkdown" });
  if (!r || r.error) throw userError((r && r.error) || "Open a channel in Teams, then try again.");
  r.md = await withTeamsPack(r.md, r.team);
  return r;
}

// Same idea as the course card: stop, or continue/redo the capture of this team.
let teamsPending = false;
async function startTeamsCapture() {
  teamsPending = true;
  renderHero();
  try {
    const r = await askTeams({ action: "teamsStart" });
    if (!r || r.ok === false) throw userError((r && r.error) || "Open a team's channel in Teams, then try again.");
    status("Capturing… you can close this popup.");
    setTimeout(() => { teamsPending = false; renderHero(); }, 5000); // in case no state change arrives
  } catch (e) { teamsPending = false; renderHero(); fail(e); }
}

// What the Teams tab is doing now. Asked quietly: never starts anything by itself.
async function refreshTeams() {
  current.teams = null;
  current.teamsOn = await hasTeamsAccess();
  if (!current.tab) current.tab = await activeTab();
  // Teams is only worth showing on Teams, or while the browser still has to allow it.
  $("teamscard").style.display = !current.teamsOn || TEAMS_RE.test((current.tab && current.tab.url) || "") ? "" : "none";
  if (current.teamsOn && TEAMS_RE.test((current.tab && current.tab.url) || "")) {
    try {
      const r = await chrome.tabs.sendMessage(current.tab.id, { action: "teamsStatus" }, { frameId: 0 });
      if (r && r.ok) current.teams = r;
    } catch (e) { /* no reader in this tab yet */ }
  }
  renderTeams();
  renderHero();
}

function renderTeams() {
  const t = current.teams;
  const s = t && t.state;
  const running = !!s && s.status === "running" && !isStale(s);
  $("teamsbar").style.display = t ? "" : "none";
  $("teamsbar").textContent = !s ? "Not captured yet." : running ? (s.percent || 0) + "% · " + (s.detail || "Reading")
    : isStale(s) ? "Capture was interrupted." : s.status === "error" ? "Capture stopped: " + (s.error || "unknown error")
    : s.status === "cancelled" ? "Stopped. " + plural(s.posts || 0, "post") + ", " + plural(s.files || 0, "file") + " so far."
    : "Done. " + plural(s.posts || 0, "post") + ", " + plural(s.files || 0, "file") + ".";
  $("teamsstop").style.display = running ? "" : "none";
  $("teamsrun").style.display = t && !running ? "" : "none";
  $("teamsrun").textContent = !s ? "Capture this team" : (isStale(s) || s.status === "cancelled" || s.status === "error") ? "Continue capture" : "Capture again";
}

$("teamsstop").onclick = async () => {
  try { await chrome.tabs.sendMessage(current.tab.id, { action: "teamsCancel" }, { frameId: 0 }); status("Stopping… what is read so far is kept."); }
  catch (e) { fail(e); }
};
$("teamsrun").onclick = () => startTeamsCapture();

async function renderTeamsCard() {
  const on = await hasTeamsAccess();
  current.teamsOn = on;
  // Teams works by itself like the HTU sites. The button only appears when the
  // browser has not given CourseLens those sites (Firefox asks the student).
  $("teamsallow").style.display = on ? "none" : "";
  if (!on) $("teamscard").style.display = "";
  $("teamsallow").textContent = "Allow Teams access";
  $("teamsinfo").textContent = on
    ? "Teams is on automatically. Open a class team's channel: CourseLens reads its posts, files and assignment files by itself."
    : "Your browser has not allowed CourseLens on Microsoft Teams yet. Allow it once and class teams are read automatically. Read-only.";
}

// Must be called straight from the click for the browser to show its prompt.
$("teamsallow").onclick = () => chrome.permissions.request({ origins: TEAMS_ORIGINS })
  .then(async (ok) => {
    if (!ok) throw userError("Teams was not allowed. Nothing changed.");
    await chrome.runtime.sendMessage({ action: "teamsSync" });
    current.tab = await activeTab();
    if (TEAMS_RE.test(current.tab.url || "")) {
      await chrome.scripting.executeScript({ target: { tabId: current.tab.id, allFrames: true }, files: TEAMS_FILES }).catch(() => {});
    }
    status("Teams is on. Open a channel in Teams and it is read by itself.");
    await renderTeamsCard();
    await refreshCourse();
    return refreshTeams();
  })
  .catch(fail);

$("heroHint").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#install") }); };

// --- Semester planner: every captured course + saved SIS pages, all local ----
async function plannerInputs() {
  const all = await chrome.storage.local.get(null);
  const crawls = [], sis = [];
  Object.keys(all || {}).forEach((k) => {
    if (k.startsWith("crawl:") && all[k] && (all[k].pages || []).length) crawls.push(all[k]);
    else if (k.startsWith("sis:") && all[k] && all[k].md) sis.push(all[k]);
  });
  sis.sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
  return { crawls, sis };
}

async function plannerText() {
  const { crawls, sis } = await plannerInputs();
  if (!crawls.length) throw userError("No course captured yet. Open a course on eLearning first; CourseLens captures it, then the planner can use it.");
  let pack = "";
  if ($("pack").checked) {
    const { profile = {} } = await chrome.storage.sync.get("profile");
    pack = HTBundle.packMarkdown([await loadPack("packs/semester-planner.md")], profile);
  }
  return { md: HTPlanner.plannerMarkdown({ crawls, sis, pack }), courses: crawls.length };
}

async function refreshPlanCount() {
  const { crawls } = await plannerInputs();
  current.planCourses = crawls.length;
  renderHero();
}

$("plan").onclick = () => exclusive("plan", async () => {
  try {
    const { md, courses } = await plannerText();
    await navigator.clipboard.writeText(md);
    copied("Semester plan copied (" + plural(courses, "course") + ", " + humanSize(md.length) + "). Now paste it into your AI chat (" + PASTE + ").");
  } catch (e) { fail(e); }
});

$("plandl").onclick = () => exclusive("plandl", async () => {
  try {
    const { md } = await plannerText();
    download(md, "htu-semester-plan.md", "text/markdown");
    status("Downloaded htu-semester-plan.md");
  } catch (e) { fail(e); }
});

// A click takes effect once. Locks start synchronously, before the first await,
// so rapid clicks cannot launch duplicate exports or downloads.
async function exclusive(id, fn) {
  if (pending.has(id)) return;
  pending.add(id);
  $(id).classList.add("busy");
  $(id).setAttribute("aria-busy", "true");
  syncControls();
  try {
    await fn();
  } finally {
    pending.delete(id);
    $(id).classList.remove("busy");
    $(id).setAttribute("aria-busy", "false");
    syncControls();
  }
}

function humanSize(n) {
  if (!n) return "0 KB";
  return n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
}

async function storedBundle(courseId) {
  const key = "bundle:" + courseId;
  const data = await chrome.storage.local.get(key);
  return data[key] || null;
}

// Transcript text cached by the service worker, keyed by video id.
async function cachedTranscripts(crawl) {
  const videos = HTTranscripts.collect(HTBundle.chosen(crawl).pages || []);
  if (!videos.length) return {};
  const data = await chrome.storage.local.get(videos.map((v) => "tx:" + v.id));
  const out = {};
  // Same rule as the service worker: cached Vimeo auto-captions are garbage for
  // Arabic lectures, so they count as missing and Whisper re-runs them (the
  // popup's "missing video" count and fresh bundles must not resurrect them).
  videos.forEach((v) => { const rec = data["tx:" + v.id]; if (rec && rec.text && rec.source !== "vimeo-captions") out[v.id] = rec; });
  return out;
}

// Text the local helper read from pictures and scanned PDF pages.
async function cachedOcr(crawl) {
  const jobs = globalThis.HTOcr ? HTOcr.collect(HTBundle.chosen(crawl).pages || []) : [];
  if (!jobs.length) return {};
  const data = await chrome.storage.local.get(jobs.map((j) => "ocr:" + j.id));
  const out = {};
  jobs.forEach((j) => { const rec = data["ocr:" + j.id]; if (rec && typeof rec.text === "string") out[j.id] = rec; });
  return out;
}

function setProgress(done, total, current, kind) {
  if (done == null || total == null) { $("progress").style.display = "none"; return; }
  const finished = Math.max(0, Number(done) || 0);
  const count = Math.max(0, Number(total) || 0);
  const percent = count ? Math.min(100, Math.round((finished / count) * 100)) : 0;
  $("progress").style.display = "";
  $("pct").textContent = percent + "%";
  $("progfill").style.width = percent + "%";
  $("progtxt").textContent = (count ? finished + "/" + count : "Starting") + (current ? " — " + current : "");
  $("progtxt").title = current || "";
  $("progressbar").setAttribute("aria-valuenow", String(percent));
  $("progressbar").setAttribute("aria-label", kind === "transcribing" ? "Transcript progress" : "Course crawl progress");
}

function crawlStatusText() {
  const c = current.crawl;
  if (crawlPending) return crawlPendingLabel;
  if (!c) return "Not read yet.";
  if (c.status === "running") return "Reading course pages…";
  if (c.status === "transcribing") return HTProgress.slowNote(c) || "Turning videos into text on your computer…";
  if (c.status === "error") {
    const ex = HTErrors.explain(c.error || "unknown error");
    return "Stopped: " + ex.title + " — " + ex.fix;
  }
  const stats = HTBundle.bundleStats(c.pages);
  const label = c.status === "done" ? "Read" : "Partly read";
  const n = (v, word) => v + " " + word + (v === 1 ? "" : "s");
  const ready = current.bundle ? " Bundle ready (" + humanSize(current.bundle.size || (current.bundle.markdown || "").length) + ")." : "";
  const tx = c.transcriptCount ? " " + n(c.transcriptCount, "transcript") + "." : "";
  const tProblem = c.transcribeError ? (() => { const ex = HTErrors.explain(c.transcribeError); return " Transcripts: " + ex.title + " — " + ex.fix; })() : "";
  const bProblem = c.bundleError ? (() => { const ex = HTErrors.explain(c.bundleError); return " Bundle: " + ex.title + " — " + ex.fix; })() : "";
  const note = c.transcribeNote ? " " + c.transcribeNote : "";
  return label + ": " + n(stats.pages, "page") + ", " + n(stats.videos, "video") + ", " +
    n(stats.deadlines, "deadline") + ", " + n(stats.attachments, "file") + "." + tx + ready + tProblem + bProblem + note;
}

// Google Drive: private videos and Google Docs are read with the student's own Google sign-in,
// only after the browser asks (one click here).
const DRIVE_ORIGINS = ["https://drive.google.com/*", "https://docs.google.com/*", "https://drive.usercontent.google.com/*"];
async function renderExtras() {
  const pages = (current.crawl && current.crawl.pages) || [];
  $("imgs").style.display = pages.length && HTOcr.collect(pages).length ? "" : "none";
  const google = pages.some((p) => /(?:drive|docs)\.google\.com/.test(String(p.markdown || "")) || (p.videos || []).some((v) => /google\.com/.test((v && v.url) || "")));
  let has = false;
  try { has = !!chrome.permissions && (await chrome.permissions.contains({ origins: DRIVE_ORIGINS })); } catch (e) { has = false; }
  $("drivego").style.display = google && !has ? "" : "none";
}
$("imgs").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("pics/index.html?course=" + encodeURIComponent(current.courseId)) });
$("drivego").onclick = () => chrome.permissions.request({ origins: DRIVE_ORIGINS })
  .then((ok) => { if (!ok) throw userError("Not allowed, so private Drive videos and Google Docs stay unread."); $("drivego").style.display = "none"; status("Allowed. Press Read course again to include them."); })
  .catch(fail);

function renderCrawl() {
  renderExtras().catch(() => {});
  const hasCourse = !!current.courseId;
  // Before the first capture the big button is the only thing to press.
  $("coursecard").style.display = hasCourse && (current.crawl || crawlPending || crawlNeedsReload) ? "" : "none";
  $("crawl").style.display = hasCourse ? "" : "none";
  $("bundle").style.display = hasCourse ? "" : "none";
  if (!hasCourse) {
    $("crawlbar").textContent = "";
    setProgress(null, null);
    syncControls();
    return;
  }
  const c = current.crawl;
  const busy = !!c && (c.status === "running" || c.status === "transcribing");
  $("crawl").textContent = crawlNeedsReload ? "Reload course page" : crawlPending ? crawlPendingLabel : !c ? "Read course"
    : isStale(c) ? "Continue reading"
    : c.status === "running" ? "Stop reading"
    : c.status === "transcribing" ? "Stop transcripts"
    : c.status === "done" ? "Read course again"
    : c.status === "error" ? "Try again"
    : "Continue reading";
  $("crawl").classList.toggle("busy", busy || crawlPending);
  $("crawl").setAttribute("aria-busy", String(busy || crawlPending));
  $("crawlbar").textContent = crawlStatusText();
  // Once a course is read without problems, the line under the big button says it all.
  $("crawlbar").style.display = c && c.status === "done" && !c.transcribeError && !c.bundleError && !c.transcribeNote ? "none" : "";
  $("crawlbar").title = [c && c.error, c && c.transcribeError, c && c.bundleError].filter(Boolean).join("\n");
  $("setup").classList.toggle("attn", !!(c && c.transcribeError));
  syncControls();
  if (c && c.status === "running") setProgress(c.done, c.total, c.current, "running");
  else if (c && c.status === "transcribing") {
    const tr = c.tr || {};
    setProgress(tr.done || 0, tr.total || 0, tr.current, "transcribing");
  } else if (crawlPending) setProgress(0, 0, "Contacting the course page…", "running");
  else setProgress(null, null);
}

async function refreshCourse() {
  await loadSites();
  current.needsAccess = !(await hasHtuAccess());
  current.tab = await activeTab();
  $("pagecard").style.display = isElearning(current.tab.url || "") ? "" : "none";
  $("packLabel").textContent = noHtu(current.tab.url || "") ? "Add study notes to what you copy" : "Add HTU and Pearson rules to what you copy";
  renderSites();
  const m = COURSE_RE.exec(current.tab.url || "");
  current.courseId = m ? m[1] : "";
  current.crawl = current.courseId ? await chrome.runtime.sendMessage({ action: "crawlGet", courseId: current.courseId }) : null;
  current.bundle = current.courseId ? await storedBundle(current.courseId) : null;
  await countMissing();
  renderCrawl();
  maybeAutoTranscribe();
  refreshPlanCount().catch(() => {});

  // A service worker that was recycled mid-transcription leaves the state at
  // "transcribing" with no job behind it; finish the bundle from cached text.
  const c = current.crawl;
  if (c && c.status === "transcribing") {
    const age = Date.now() - (Date.parse(c.updatedAt || "") || 0);
    if (age > 20 * 60 * 1000) {
      const rebuilt = await chrome.runtime.sendMessage({ action: "bundleRebuild", courseId: current.courseId });
      if (rebuilt && rebuilt.status) current.crawl = rebuilt;
      current.bundle = await storedBundle(current.courseId);
      renderCrawl();
    }
  }
}

// Resolves true when the tab finishes loading (content scripts are in), false on timeout.
function waitForTabLoad(tabId, timeoutMs) {
  if (!chrome.tabs.onUpdated || !chrome.tabs.onUpdated.addListener) return Promise.resolve(false);
  return new Promise((resolve) => {
    const done = (ok) => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(listener); resolve(ok); };
    const listener = (id, info) => { if (id === tabId && info.status === "complete") setTimeout(() => done(true), 800); };
    const timer = setTimeout(() => done(false), timeoutMs || 20000);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

$("crawl").onclick = async () => {
  if (crawlPending) return;
  const { tab, courseId, crawl } = current;
  if (!courseId) return;
  if (crawlNeedsReload) {
    crawlNeedsReload = false;
    status("Reloading the course page…");
    try {
      await chrome.tabs.reload(tab.id);
      // Carry on by itself once the page has loaded, instead of asking again.
      if (await waitForTabLoad(tab.id)) {
        current.crawl = await chrome.runtime.sendMessage({ action: "crawlGet", courseId });
        renderCrawl();
        // The page may have auto-started the capture itself on load.
        if (current.crawl && current.crawl.status === "running") return status("Capturing… you can close this popup.");
        status("Course page reloaded. Starting…");
        return $("crawl").onclick();
      }
      status("Course page reloaded. Click Capture course again.");
    } catch (e) { fail(e); }
    renderCrawl();
    return;
  }
  const running = crawl && crawl.status === "running" && !isStale(crawl);
  const transcribing = crawl && crawl.status === "transcribing";
  const partial = crawl && (crawl.status === "cancelled" || crawl.status === "error" || isStale(crawl)) && (crawl.pages || []).length > 0;
  const resume = !!partial;
  crawlPending = true;
  crawlPendingLabel = running ? "Cancelling…" : transcribing ? "Stopping transcript…" : resume ? "Continuing…" : "Starting…";
  renderCrawl();

  if (running) {
    try {
      await chrome.tabs.sendMessage(tab.id, { action: "crawlCancel", courseId });
      status("Cancelling…");
    } catch (e) { fail(e); }
    finally { crawlPending = false; crawlPendingLabel = ""; renderCrawl(); }
    return;
  }
  if (transcribing) {
    try {
      current.crawl = await chrome.runtime.sendMessage({ action: "transcribeCancel", courseId });
      current.bundle = await storedBundle(courseId);
      status("Transcript stopped. Bundle keeps what was captured.");
    } catch (e) { fail(e); }
    finally { crawlPending = false; crawlPendingLabel = ""; renderCrawl(); }
    return;
  }

  const skip = resume ? crawl.pages.map((p) => p.source_url).filter(Boolean) : [];
  status(resume ? "Continuing…" : "Reading the course… you can close this popup.");
  const attempt = ++crawlAttempt;
  const startTimeout = setTimeout(() => crawlStartTimedOut(attempt), 10000);
  try {
    // Starting is acknowledged through crawl storage updates. The message
    // itself may stay open until the crawl ends, so do not await it here.
    const startMsg = { action: "crawlStart", courseId, resume, skip };
    const sendStart = () => chrome.tabs.sendMessage(tab.id, startMsg);
    const injectAndRetry = async () => {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["lib/debug.js", "vendor/pdfjs/pdf.min.js", "lib/pdf.js", "lib/office.js", "lib/progress.js", "lib/pagebar.js", "lib/auto-rule.js", "lib/html2md.js", "content/extract.js", "content/crawl.js"],
      });
      return sendStart();
    };
    sendStart()
      .catch((e) => {
        const msg = (e && e.message) || String(e || "");
        if (/Receiving end does not exist|Could not establish connection/i.test(msg)) return injectAndRetry();
        throw e;
      })
      .then((r) => {
        if (attempt !== crawlAttempt) return;
        clearTimeout(startTimeout);
        crawlPending = false; crawlPendingLabel = "";
        if (r && r.ok === false) fail(r.error);
        renderCrawl();
      })
      .catch((e) => {
        if (attempt !== crawlAttempt) return;
        clearTimeout(startTimeout);
        crawlPending = false; crawlPendingLabel = "";
        crawlNeedsReload = true;
        const msg = (e && e.message) || String(e || "");
        status("Could not reach the course page script. Reload the course tab, then click Reload page & start." + (msg ? " (" + msg + ")" : ""));
        renderCrawl();
      });
  } catch (e) {
    clearTimeout(startTimeout);
    crawlPending = false; crawlPendingLabel = "";
    fail(e);
    renderCrawl();
  }
};

$("bundle").onclick = () => exclusive("bundle", async () => {
  const c = current.crawl;
  if (!c || !(c.pages || []).length) return status("Read the course first.");
  try {
    // The service worker builds the bundle when the crawl (and transcript pass)
    // finishes. Reuse it only when the pack setting matches; otherwise rebuild.
    const { md, stored } = await courseMarkdown();
    download(md, slug(c.courseTitle) + "-bundle.md", "text/markdown");
    const tx = (c.skipWeeks || []).length ? Object.keys(await cachedTranscripts(c)).length
      : (c.transcriptCount || (stored && stored.transcripts) || 0);
    await countMissing();
    const gap = missingNote();
    status("Saved " + howMuch() + " as a file: " + plural(HTBundle.chosen(c).pages.length, "page") + ", " + plural(tx, "transcript") + ", " + humanSize(md.length) + "." + (gap ? " " + gap : "") +
      " Wait for the download to finish before you attach it. A file ending in .crdownload is not finished: open your browser's Downloads and press Keep.");
  } catch (e) { fail(e); }
});

// An older helper is installed: remind until the student runs the setup again.
function showHelperUpdate(outdated) {
  $("helperUpd").style.display = outdated ? "inline-block" : "none";
}
chrome.storage.local.get("helperOutdated", (d) => showHelperUpdate(!!(d && d.helperOutdated)));
$("helperUpd").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#install") }); };

// Both halves of a mismatch get a line: a downloaded update waiting to start,
// and a video reader newer than this extension.
function showUpdateReady(version) {
  const ready = !!version && HTUpdates.newer(version, VERSION);
  $("updateReady").textContent = ready ? "CourseLens " + version + " is ready. Update now (takes a second)" : "";
  $("updateReady").style.display = ready ? "inline-block" : "none";
}
function showReaderNewer(newer) {
  $("readerNewer").style.display = newer ? "inline-block" : "none";
}
chrome.storage.local.get(["updateReady", "readerNewer"], (d) => {
  showUpdateReady(d && d.updateReady);
  showReaderNewer(!!(d && d.readerNewer));
});
$("updateReady").onclick = (e) => { e.preventDefault(); chrome.runtime.reload(); };
$("readerNewer").onclick = async (e) => {
  e.preventDefault();
  await HTUpdates.askStore(); // a store copy shows "Update now" if the store has it
  const d = await chrome.storage.local.get("updateReady");
  if (!d.updateReady || !HTUpdates.newer(d.updateReady, VERSION)) chrome.tabs.create({ url: HTUpdates.RELEASES });
};

// Store installs update by themselves. A copy installed by hand cannot, so once
// a day it asks GitHub for the newest version number and says if there is one.
async function checkForNewer() {
  await HTUpdates.askStore();
  const latest = await HTUpdates.newerRelease();
  if (!latest) return;
  $("newVersion").textContent = "CourseLens " + latest + " is out. You have " + VERSION + ". Get the new one";
  $("newVersion").style.display = "inline-block";
}
$("newVersion").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: HTUpdates.RELEASES }); };
checkForNewer().catch(() => {}); // offline: ask again next time

// A quiet step sends no news, so look at the clock while one is running.
setInterval(() => { if (current.crawl && current.crawl.status === "transcribing") renderCrawl(); }, 5000);

// Live progress: the service worker writes the course and its progress as pages/transcripts arrive.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.helperOutdated) showHelperUpdate(!!changes.helperOutdated.newValue);
  if (area === "local" && changes.updateReady) showUpdateReady(changes.updateReady.newValue);
  if (area === "local" && changes.readerNewer) showReaderNewer(!!changes.readerNewer.newValue);
  if (area === "local" && Object.keys(changes).some((k) => k.startsWith("crawl:") && !k.endsWith(":" + current.courseId))) {
    refreshPlanCount().catch(() => {});
  }
  if (area === "local" && current.teams && changes[current.teams.key]) {
    current.teams.state = changes[current.teams.key].newValue;
    teamsPending = false;
    renderTeams();
    renderHero();
  }
  if (area !== "local" || !current.courseId) return;
  const bkey = "bundle:" + current.courseId;
  const crawlNow = HTProgress.changed(current.crawl, changes, current.courseId);
  if (crawlNow !== undefined) {
    current.crawl = crawlNow;
    crawlAttempt += 1; // Invalidate any start timeout or late response.
    crawlPending = false;
    crawlPendingLabel = "";
    crawlNeedsReload = false;
    renderCrawl();
    countMissing().then(renderCrawl);
  }
  if (changes[bkey]) { current.bundle = changes[bkey].newValue; renderCrawl(); }
});

$("setup").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#install") });

$("openai").onclick = () => openAi();
$("msgclose").onclick = () => status("");
// --- Another university ------------------------------------------------------
function renderSites() {
  const list = $("uniList");
  list.textContent = "";
  customSites.forEach((s) => {
    const li = document.createElement("li");
    li.textContent = HTSite.displayName(s.origin) + " ";
    const rm = document.createElement("button");
    rm.textContent = "Remove";
    rm.onclick = () => removeSite(s.origin);
    li.appendChild(rm);
    list.appendChild(li);
  });
}

async function removeSite(origin) {
  customSites = customSites.filter((s) => s.origin !== origin);
  await chrome.storage.local.set({ [HTSite.KEY]: customSites });
  try { await chrome.permissions.remove({ origins: [HTSite.matchPattern(origin)] }); } catch (e) { /* already gone */ }
  await chrome.runtime.sendMessage({ action: "sitesSync" });
  renderSites();
  status("Removed. Captured courses stay on this computer.");
}

// One press on a university's own eLearning. Must run straight from the click, or
// the browser will not ask. Saved first: its permission window can close the
// popup, and the background finishes the job when the permission arrives.
async function addUni(origin) {
  const before = customSites;
  customSites = before.filter((s) => s.origin !== origin).concat({ origin, name: HTSite.displayName(origin) });
  chrome.storage.local.set({ [HTSite.KEY]: customSites });
  let ok = false;
  try { ok = await chrome.permissions.request({ origins: [HTSite.matchPattern(origin)] }); } catch (e) { ok = false; }
  if (!ok) {
    customSites = before;
    await chrome.storage.local.set({ [HTSite.KEY]: before });
    return status("Not allowed, so nothing changed. Press the button again and choose Allow.");
  }
  await chrome.runtime.sendMessage({ action: "sitesSync" });
  await chrome.tabs.reload(current.tab.id); // so reading starts on this page
  renderSites();
  await refreshCourse();
  status("Done. Sign in if asked, then open a course.");
}

// The address is asked for in one place only: the setup page.
$("uniAdd").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#site") });

$("openPortal").onclick = () => chrome.tabs.create({ url: "https://sis.htu.edu.jo/" });
$("openTeams").onclick = () => chrome.tabs.create({ url: "https://teams.microsoft.com/" });
// Real reviews can only come from the student's own store account.
const STORE_REVIEWS = /Firefox/.test(navigator.userAgent) ? "https://addons.mozilla.org/en-US/firefox/addon/courselens/reviews/"
  : "https://chromewebstore.google.com/detail/courselens/poiifhhhgcdkiidpdbjgldpaeofecilo/reviews";
$("rate").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: STORE_REVIEWS }); };
$("help").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#done") }); };
$("newhere").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html") }); };
// First weeks: point new students to the 1-minute setup until it's done.
Promise.resolve(chrome.storage.local.get("onboarded")).then((d) => { if (!(d && d.onboarded)) $("newhere").style.display = "block"; }).catch(() => {});
Promise.resolve(chrome.storage.sync.get("profile")).then((d) => { current.ais = window.HTAiSites ? HTAiSites.chosen(d && d.profile) : []; }).catch(() => {});
// Optional tips. Money is handled on PayPal or in the bank app, never here.
$("star").onclick = () => chrome.tabs.create({ url: "https://github.com/Omarmubx7/courselens" });
$("support").onclick = (e) => {
  e.preventDefault();
  const open = $("supportNote").hidden;
  $("supportNote").hidden = !open;
  $("support").setAttribute("aria-expanded", String(open));
  // The popup is at most 600px tall: bring the opened choices into view.
  if (open && $("supportNote").scrollIntoView) $("supportNote").scrollIntoView({ block: "nearest" });
};
$("paypal").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: "https://www.paypal.com/ncp/payment/PYM5UH4KYAL6N" }); };
$("fb").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: "https://courselens.mubx.dev/feedback" + (VERSION ? "?v=" + VERSION : "") }); };

$("opt").onclick = () => chrome.runtime.openOptionsPage();

// --- Debug log ----------------------------------------------------------------
const note = (event, data) => { if (globalThis.HTDebug) HTDebug.log(event, data); };
if (globalThis.HTDebug) HTDebug.start("popup");
document.addEventListener("click", (e) => {
  const b = e.target && e.target.closest && e.target.closest("button, a");
  if (b && b.id) note("click " + b.id);
}, true);
if (globalThis.MutationObserver) {
  new MutationObserver(() => { if ($("s").textContent) note("popup message", { message: $("s").textContent }); })
    .observe($("s"), { childList: true, characterData: true, subtree: true });
}
Promise.resolve(chrome.storage.local.get("debug:on")).then((d) => {
  $("debugOn").checked = !!(d && d["debug:on"]);
  $("debugcard").open = $("debugOn").checked;
  note("popup opened");
}).catch(() => {});
$("debugOn").onchange = async () => {
  await chrome.storage.local.set({ "debug:on": $("debugOn").checked });
  note("recording started");
  status($("debugOn").checked ? "Recording. Repeat the problem, then press Save debug log." : "Recording stopped.");
};
$("debugSave").onclick = () => exclusive("debugSave", async () => {
  try {
    await chrome.runtime.sendMessage({ action: "debugFlush" });
    const env = await chrome.runtime.sendMessage({ action: "debugEnv" });
    download(await HTDebug.save(env), "courselens-debug-" + new Date().toISOString().replace(/[:.]/g, "-") + ".txt", "text/plain");
    status("Debug log saved to your downloads.");
  } catch (e) { fail(e); }
});
$("debugClear").onclick = async () => {
  await chrome.runtime.sendMessage({ action: "debugClear" });
  status("Debug log cleared.");
};

refreshCourse().catch(fail);
renderTeamsCard().then(refreshTeams).catch(() => {});

