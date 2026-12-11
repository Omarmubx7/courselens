const $ = (id) => document.getElementById(id);
const status = (t) => { $("s").textContent = t; hideNext(); };
// After a copy: one button that opens the student's AI chat, ready to paste.
const PASTE = navigator.platform && /Mac/i.test(navigator.platform) ? "⌘+V" : "Ctrl+V";
function hideNext() { const n = document.getElementById("next"); if (n) n.style.display = "none"; }
function copied(text) {
  $("s").textContent = text;
  const site = window.HTAiSites && HTAiSites.byId(current.ai);
  const btn = $("openai");
  btn.textContent = site ? "Open " + site.name + " and paste (" + PASTE + ")" : current.ai === "other" ? "" : "Choose your AI chat (one time)";
  $("next").style.display = btn.textContent ? "" : "none";
}
// One consistent way to surface failures: what broke + what the student should do.
const fail = (e) => { if (e && e.friendly) return status("⚠ " + e.message); const ex = HTErrors.explain(e); status("⚠ " + ex.title + " — " + ex.fix); };
// A message already written for the student: shown as-is, not as "Unexpected error".
const userError = (m) => Object.assign(new Error(m), { friendly: true });
const COURSE_RE = /\/course\/view\.php\?(?:[^#]*&)?id=(\d+)/;

async function loadPack(path) {
  try { const r = await fetch(chrome.runtime.getURL(path)); return r.ok ? await r.text() : ""; } catch (e) { return ""; }
}
function section(title, lines) {
  if (!lines.length) return "";
  return "\n## " + title + "\n" + lines.map((l) => "- " + l).join("\n") + "\n";
}

async function packText(courseCode) {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  const base = await Promise.all(["packs/htu-core.md", "packs/pearson-criteria.md"].map(loadPack));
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
  if (withPack) out += "\n<!-- CONTEXT PACK -->\n" + (await packText(page.course_code || HTBundle.courseCode(page.course || ""))).trim() + "\n";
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
const current = { tab: null, courseId: "", crawl: null, bundle: null, missing: 0 };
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
  status("This course page did not answer. Reload it, then click Crawl again.");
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
  $("tx").disabled = active || pending.has("tx");
  $("crawl").disabled = crawlPending;
  renderHero();
}

// --- Hero: one big button that does the right thing for this tab ----------
const HTU_RE = /^https:\/\/elearning\.htu\.edu\.jo\//;
const plural = (v, word) => v + " " + word + (v === 1 ? "" : "s");

const SIS_RE = /^https:\/\/sis\.htu\.edu\.jo\//;

// Firefox lets the student switch site access off; without it the popup can't
// even see the tab's address, so ask for access first.
const HTU_ORIGINS = ["https://elearning.htu.edu.jo/*", "https://sis.htu.edu.jo/*"];
async function hasHtuAccess() {
  try { return !chrome.permissions || !chrome.permissions.contains || (await chrome.permissions.contains({ origins: HTU_ORIGINS })); }
  catch (e) { return true; }
}

// "running" with no news for minutes means nothing is capturing any more.
const isStale = (c) => !!c && c.status === "running" && !!Date.parse(c.updatedAt || "") && Date.now() - Date.parse(c.updatedAt) > 3 * 60 * 1000;

function heroState() {
  if (current.needsAccess) {
    return { title: "Allow access to HTU sites", sub: "Your browser turned off HTU Bridge's access to elearning.htu.edu.jo and sis.htu.edu.jo. It needs it to read your course pages (nothing else).", go: "Allow access", act: "grant" };
  }
  const url = (current.tab && current.tab.url) || "";
  if (SIS_RE.test(url) && /\/classes\.aspx/i.test(url)) {
    return { title: "SIS course search", sub: "Look up many course numbers at once and get every offered section as a .txt for your AI to build your timetable. Only searches; nothing is registered.", go: "Search many courses", act: "sisbatch", save: false, alt: "sis" };
  }
  if (SIS_RE.test(url)) {
    return { title: "SIS page", sub: "Copies what you see on this SIS page (schedule, plan, marks, course list) for your AI. Read-only: nothing is clicked or submitted.", go: "Copy SIS page for AI", act: "sis" };
  }
  if (!HTU_RE.test(url)) {
    return { title: "Open your HTU eLearning", sub: "Sign in and open any course. HTU Bridge captures it for you automatically.", go: "Open eLearning", act: "open" };
  }
  if (!current.courseId) {
    return { title: "This page", sub: "Copies it with HTU/Pearson context, ready to paste into your AI.", go: "Copy page for AI", act: "page", save: true };
  }
  const c = current.crawl;
  const pages = c && c.pages ? c.pages.length : 0;
  if (crawlNeedsReload) return { title: "Page needs a refresh", sub: "Reload the course page and HTU Bridge will start.", go: "Reload page", act: "crawl" };
  if (crawlPending) return { title: "Starting…", sub: crawlPendingLabel, go: "Starting…", disabled: true, pct: 0 };
  if (c && isStale(c)) {
    return { title: "Capture was interrupted", sub: "The course tab was closed or reloaded. Continue from where it stopped.", go: "Continue capture", act: "crawl" };
  }
  if (c && c.status === "running") {
    const pct = c.total ? Math.min(100, Math.round((c.done / c.total) * 100)) : 0;
    return {
      title: "Capturing course… " + pct + "%",
      sub: (c.total ? "Page " + c.done + " of " + c.total + ", " + HTProgress.label(HTProgress.secondsLeft(c.startedAt, c.done, c.total)) : "Listing activities") + ". You can close this popup; it keeps going.",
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
  const stats = HTBundle.bundleStats(c.pages);
  const line = [plural(stats.pages, "page"), plural(stats.videos, "video"), plural(stats.deadlines, "deadline")].join(" · ");
  if (c.status === "transcribing") {
    const tr = c.tr || {};
    const pct = tr.total ? Math.min(100, Math.round(((tr.done || 0) / tr.total) * 100)) : 0;
    const eta = tr.done ? ", " + HTProgress.label(HTProgress.secondsLeft(c.transcribeAt, tr.done, tr.total)) : "";
    return { title: "Course ready · transcribing " + pct + "%" + eta, sub: line + ". Transcripts are added as they finish.", go: "Copy course for AI", act: "course", save: true, pct };
  }
  const partial = c.status !== "done";
  const version = chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "";
  if (!partial && version && c.extVersion !== version) {
    return { title: "Course ready (older capture)", sub: line + ". Captured by an older HTU Bridge: press Re-crawl course below to get this version's fixes.", go: "Copy course for AI", act: "course", save: true };
  }
  return { title: partial ? "Course partly captured" : "Course ready", sub: line, go: "Copy course for AI", act: "course", save: true };
}

function renderHero() {
  const st = heroState();
  $("heroTitle").textContent = st.title;
  $("heroSub").textContent = st.sub;
  $("go").textContent = pending.has("go") ? "Copying…" : st.go;
  $("go").disabled = !!st.disabled || pending.has("go");
  $("save").style.display = st.save ? "" : "none";
  $("save").disabled = pending.has("save");
  $("heroBar").style.display = st.pct == null ? "none" : "";
  $("heroFill").style.width = (st.pct || 0) + "%";
  const c = current.crawl;
  $("heroHint").style.display = c && c.transcribeError ? "inline-block" : "none";
  const idle = c && c.status !== "running" && c.status !== "transcribing";
  const showTx = !!(st.act === "course" && idle && current.missing > 0);
  $("txgo").style.display = showTx ? "" : "none";
  $("txgo").disabled = pending.has("txgo");
  $("plan").style.display = current.planCourses > 0 ? "" : "none";
  $("plan").disabled = pending.has("plan");
  $("plan").textContent = pending.has("plan") ? "Building plan…"
    : "Copy semester plan for AI (" + plural(current.planCourses || 0, "course") + ")";
  $("txgo").textContent = pending.has("txgo") ? "Starting transcripts…"
    : "Get video transcripts (" + current.missing + " missing)";
}

async function countMissing() {
  const c = current.crawl;
  if (!c || !(c.pages || []).length) { current.missing = 0; return 0; }
  const total = HTTranscripts.collect(c.pages).length;
  current.missing = total - Object.keys(await cachedTranscripts(c)).length;
  return current.missing;
}

async function startTranscripts(quiet) {
  const r = await chrome.runtime.sendMessage({ action: "transcribeStart", courseId: current.courseId });
  if (quiet) return r;
  if (r && r.ok === false) fail(r.error);
  else if (r && r.queued) status("Transcribing " + r.missing + " video(s) locally. You can close this popup.");
  else if (r && !r.missing) status("All videos already have transcripts.");
  return r;
}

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
  const pack = withPack ? await packText(HTBundle.courseCode(c.courseTitle || "")) : "";
  return { md: HTBundle.bundleMarkdown(c, { pack, transcripts: await cachedTranscripts(c) }), stored };
}

$("go").onclick = () => {
  const st = heroState();
  if (st.disabled) return;
  if (st.act === "open") return chrome.tabs.create({ url: "https://elearning.htu.edu.jo/my/" });
  if (st.act === "grant") {
    // Must be called straight from the click for the browser to show its prompt.
    return chrome.permissions.request({ origins: HTU_ORIGINS })
      .then((ok) => { if (!ok) throw userError("Access was not allowed. HTU Bridge can't read HTU pages without it."); return refreshCourse(); })
      .catch(fail);
  }
  if (st.act === "crawl") return $("crawl").onclick();
  if (st.act === "page") return run("go", copyPage)();
  if (st.act === "sisbatch") return exclusive("go", async () => {
    try {
      let r;
      try { r = await chrome.tabs.sendMessage(current.tab.id, { action: "sisBatchOpen" }); }
      catch (e) { throw userError("Refresh the SIS page (F5) so HTU Bridge can load on it, then try again."); }
      if (!r || !r.ok) throw userError("Open SIS → Course search (Classes.aspx), refresh it, then try again.");
      status("The search box is open on the SIS page (bottom right). Paste your course numbers there.");
      window.close();
    } catch (e) { fail(e); }
  });
  if (st.act === "sis") return exclusive("go", async () => {
    try {
      let r;
      try { r = await chrome.tabs.sendMessage(current.tab.id, { action: "sisMarkdown" }); }
      catch (e) { throw userError("Reload the SIS page (it was open before HTU Bridge was installed or updated), then try again."); }
      if (!r || r.error) throw userError((r && r.error) || "Reload the SIS page, then try again.");
      await navigator.clipboard.writeText(r.md);
      copied("Copied " + humanSize(r.md.length) + ". Now paste it into your AI chat (" + PASTE + ").");
    } catch (e) { fail(e); }
  });
  return exclusive("go", async () => {
    try {
      const { md } = await courseMarkdown();
      await navigator.clipboard.writeText(md);
      copied("Copied " + humanSize(md.length) + ". Now paste it into your AI chat (" + PASTE + ")" +
        (md.length > 400000 ? " — or use Save as file and upload it if the chat says it is too long." : "."));
    } catch (e) { fail(e); }
  });
};

$("save").onclick = () => {
  const st = heroState();
  if (st.act === "page") return run("save", savePage)();
  if (st.act === "course") return $("bundle").onclick();
};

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
  if (!crawls.length) throw userError("No course captured yet. Open a course on eLearning first; HTU Bridge captures it, then the planner can use it.");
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
  const videos = HTTranscripts.collect(crawl.pages || []);
  if (!videos.length) return {};
  const data = await chrome.storage.local.get(videos.map((v) => "tx:" + v.id));
  const out = {};
  videos.forEach((v) => { const rec = data["tx:" + v.id]; if (rec && rec.text) out[v.id] = rec; });
  return out;
}

// Video picker: which videos go into a transcripts-only export.
const pick = { key: "", checked: new Set() };

async function refreshPickerBadges() {
  const videos = current.crawl && current.crawl.pages ? HTTranscripts.collect(current.crawl.pages) : [];
  if (!videos.length) return;
  const cached = await cachedTranscripts(current.crawl);
  const done = videos.filter((v) => cached[v.id]).length;
  const el = document.getElementById("txcount");
  if (el) el.textContent = done + "/" + videos.length + " transcribed";
}

function renderVideoPicker() {
  const box = $("videopick");
  const btn = $("tx");
  const c = current.crawl;
  const videos = c && c.pages ? HTTranscripts.collect(c.pages) : [];
  if (!videos.length) { box.style.display = "none"; btn.style.display = "none"; return; }
  box.style.display = ""; btn.style.display = ""; btn.disabled = false;
  const key = current.courseId + ":" + videos.map((v) => v.id).join(",");
  if (pick.key === key) { refreshPickerBadges(); return; }
  pick.key = key;
  pick.checked = new Set(videos.map((v) => v.id));

  box.replaceChildren();
  const head = document.createElement("div");
  head.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:4px";
  const allLabel = document.createElement("label");
  allLabel.style.fontSize = "12px";
  const allBox = document.createElement("input");
  allBox.type = "checkbox"; allBox.id = "txall"; allBox.checked = true;
  allLabel.append(allBox, " All videos");
  const count = document.createElement("span");
  count.id = "txcount"; count.style.color = "#555";
  head.append(allLabel, count);
  box.appendChild(head);
  const list = document.createElement("div");
  videos.forEach((v) => {
    const row = document.createElement("label");
    row.style.cssText = "display:block;padding:1px 2px;cursor:pointer";
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.className = "txpick"; cb.dataset.id = v.id; cb.checked = true;
    row.append(cb, " " + v.title);
    list.appendChild(row);
  });
  box.appendChild(list);
  document.getElementById("txall").onchange = (e) => {
    list.querySelectorAll(".txpick").forEach((cbox) => { cbox.checked = e.target.checked; });
    pick.checked = e.target.checked ? new Set(videos.map((v) => v.id)) : new Set();
  };
  box.onchange = (e) => {
    const tgt = e.target;
    if (!tgt.classList || !tgt.classList.contains("txpick")) return;
    const id = tgt.getAttribute("data-id");
    if (tgt.checked) pick.checked.add(id); else pick.checked.delete(id);
    const all = [...list.querySelectorAll(".txpick")];
    document.getElementById("txall").checked = all.every((cbox) => cbox.checked);
  };
  refreshPickerBadges();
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
  if (!c) return "Not crawled yet.";
  if (c.status === "running") return "Crawling course pages…";
  if (c.status === "transcribing") return "Transcribing videos locally… you can close this popup.";
  if (c.status === "error") {
    const ex = HTErrors.explain(c.error || "unknown error");
    return "Stopped: " + ex.title + " — " + ex.fix;
  }
  const stats = HTBundle.bundleStats(c.pages);
  const label = c.status === "done" ? "Crawled" : "Partial";
  const n = (v, word) => v + " " + word + (v === 1 ? "" : "s");
  const ready = current.bundle ? " Bundle ready (" + humanSize(current.bundle.size || (current.bundle.markdown || "").length) + ")." : "";
  const tx = c.transcriptCount ? " " + n(c.transcriptCount, "transcript") + "." : "";
  const tProblem = c.transcribeError ? (() => { const ex = HTErrors.explain(c.transcribeError); return " Transcripts: " + ex.title + " — " + ex.fix; })() : "";
  const bProblem = c.bundleError ? (() => { const ex = HTErrors.explain(c.bundleError); return " Bundle: " + ex.title + " — " + ex.fix; })() : "";
  const note = c.transcribeNote ? " " + c.transcribeNote : "";
  return label + ": " + n(stats.pages, "page") + ", " + n(stats.videos, "video") + ", " +
    n(stats.deadlines, "deadline") + ", " + n(stats.attachments, "file") + "." + tx + ready + tProblem + bProblem + note;
}

function renderCrawl() {
  const hasCourse = !!current.courseId;
  $("coursecard").style.display = hasCourse ? "" : "none";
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
  $("crawl").textContent = crawlNeedsReload ? "Reload course page" : crawlPending ? crawlPendingLabel : !c ? "Crawl course"
    : isStale(c) ? "Resume crawl"
    : c.status === "running" ? "Cancel crawl"
    : c.status === "transcribing" ? "Cancel transcript"
    : c.status === "done" ? "Re-crawl course"
    : c.status === "error" ? "Retry crawl"
    : "Resume crawl";
  $("crawl").classList.toggle("busy", busy || crawlPending);
  $("crawl").setAttribute("aria-busy", String(busy || crawlPending));
  $("crawlbar").textContent = crawlStatusText();
  $("crawlbar").title = [c && c.error, c && c.transcribeError, c && c.bundleError].filter(Boolean).join("\n");
  $("setup").classList.toggle("attn", !!(c && c.transcribeError));
  renderVideoPicker();
  syncControls();
  if (c && c.status === "running") setProgress(c.done, c.total, c.current, "running");
  else if (c && c.status === "transcribing") {
    const tr = c.tr || {};
    setProgress(tr.done || 0, tr.total || 0, tr.current, "transcribing");
  } else if (crawlPending) setProgress(0, 0, "Contacting the course page…", "running");
  else setProgress(null, null);
}

async function refreshCourse() {
  current.needsAccess = !(await hasHtuAccess());
  current.tab = await activeTab();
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
  crawlPendingLabel = running ? "Cancelling…" : transcribing ? "Stopping transcript…" : resume ? "Resuming…" : "Starting crawl…";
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
  status(resume ? "Resuming crawl…" : "Crawling… you can close this popup.");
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
        files: ["vendor/pdfjs/pdf.min.js", "lib/pdf.js", "lib/office.js", "lib/progress.js", "lib/html2md.js", "content/extract.js", "content/crawl.js"],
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

$("tx").onclick = () => exclusive("tx", async () => {
  const c = current.crawl;
  if (!c || !(c.pages || []).length) return status("Crawl the course first.");
  const chosen = HTTranscripts.collect(c.pages).filter((v) => pick.checked.has(v.id));
  if (!chosen.length) return status("Pick at least one video.");
  try {
    const cached = await cachedTranscripts(c);
    const sourceUrl = ((c.pages.find((p) => p.source_url) || {}).source_url) || "";
    const out = HTTranscripts.transcriptPack(chosen, cached, {
      title: c.courseTitle,
      courseId: c.courseId,
      sourceUrl,
    });
    download(out.markdown, slug(c.courseTitle) + "-transcripts.md", "text/markdown");
    status("Transcripts: " + out.transcribed + "/" + out.total + " transcribed (" + out.markdown.length + " chars)");
  } catch (e) { fail(e); }
});

$("bundle").onclick = () => exclusive("bundle", async () => {
  const c = current.crawl;
  if (!c || !(c.pages || []).length) return status("Crawl the course first.");
  try {
    // The service worker builds the bundle when the crawl (and transcript pass)
    // finishes. Reuse it only when the pack setting matches; otherwise rebuild.
    const { md, stored } = await courseMarkdown();
    download(md, slug(c.courseTitle) + "-bundle.md", "text/markdown");
    const tx = (c.transcriptCount || (stored && stored.transcripts) || 0);
    status("Bundle: " + c.pages.length + " pages, " + tx + " transcripts, " + md.length + " chars");
  } catch (e) { fail(e); }
});

// Live progress: the service worker rewrites the crawl key as pages/transcripts arrive.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && Object.keys(changes).some((k) => k.startsWith("crawl:") && !k.endsWith(":" + current.courseId))) {
    refreshPlanCount().catch(() => {});
  }
  if (area !== "local" || !current.courseId) return;
  const key = "crawl:" + current.courseId;
  const bkey = "bundle:" + current.courseId;
  if (changes[key]) {
    current.crawl = changes[key].newValue;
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

$("openai").onclick = () => {
  const site = window.HTAiSites && HTAiSites.byId(current.ai);
  chrome.tabs.create({ url: site ? site.url : chrome.runtime.getURL("setup/index.html#ai") });
};
$("help").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html#done") }); };
$("newhere").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("setup/index.html") }); };
// First weeks: point new students to the 1-minute setup until it's done.
Promise.resolve(chrome.storage.local.get("onboarded")).then((d) => { if (!(d && d.onboarded)) $("newhere").style.display = "block"; }).catch(() => {});
Promise.resolve(chrome.storage.sync.get("profile")).then((d) => { current.ai = (d && d.profile && d.profile.ai) || ""; }).catch(() => {});
$("fb").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: chrome.runtime.getURL("feedback/feedback.html") }); };

$("opt").onclick = () => chrome.runtime.openOptionsPage();

refreshCourse().catch(fail);

