const $ = (id) => document.getElementById(id);
const status = (t) => ($("s").textContent = t);
// One consistent way to surface failures: what broke + what the student should do.
const fail = (e) => { const ex = HTErrors.explain(e); status("\u26a0 " + ex.title + " — " + ex.fix); };
const COURSE_RE = /\/course\/view\.php\?(?:[^#]*&)?id=(\d+)/;

async function loadPack(path) {
  try { const r = await fetch(chrome.runtime.getURL(path)); return r.ok ? await r.text() : ""; } catch (e) { return ""; }
}
function section(title, lines) {
  if (!lines.length) return "";
  return "\n## " + title + "\n" + lines.map((l) => "- " + l).join("\n") + "\n";
}

async function packText() {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  const base = await Promise.all(["packs/htu-core.md", "packs/pearson-criteria.md"].map(loadPack));
  const codes = (profile.courses || "").split(",").map((c) => c.trim().toLowerCase()).filter(Boolean);
  const course = await Promise.all(codes.map((c) => loadPack("packs/courses/" + c + ".md")));
  return HTBundle.packMarkdown(base.concat(course), profile);
}

async function build(page, withPack) {
  let fm = "---\ntype: " + page.type + "\n";
  if (page.course) fm += "course: " + JSON.stringify(page.course) + "\n";
  if (page.section) fm += "section: " + JSON.stringify(page.section) + "\n";
  fm += "source_url: " + page.source_url + "\ncaptured_at: " + page.captured_at + "\n---\n";
  let out = fm;
  if (withPack) out += "\n<!-- CONTEXT PACK -->\n" + (await packText()).trim() + "\n";
  out += "\n<!-- CONTENT -->\n# " + page.title + "\n\n" + page.markdown + "\n";
  out += section("Deadlines", page.deadlines || []);
  out += section("Videos", (page.videos || []).map((v) => "[" + v.tag + "](" + v.url + ")"));
  out += section("Attachments", (page.attachments || []).map((a) => "[" + a.name + "](" + a.url + ")"));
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
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));

const run = (fn) => async () => {
  try { const md = await build(await getPage(), $("pack").checked); await fn(md); }
  catch (e) { fail(e); }
};

$("copy").onclick = run(async (md) => {
  await navigator.clipboard.writeText(md);
  status("Copied (" + md.length + " chars)");
});
$("dl").onclick = run(async (md) => {
  download(md, "htu-page.md", "text/markdown");
  status("Downloaded");
});

$("vid").onclick = async () => {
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
};

// --- Course crawl ---------------------------------------------------------
const current = { tab: null, courseId: "", crawl: null, bundle: null };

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

  box.innerHTML = "";
  const head = document.createElement("div");
  head.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:4px";
  head.innerHTML = '<label style="font-size:12px"><input type="checkbox" id="txall" checked> All videos</label><span id="txcount" style="color:#555"></span>';
  box.appendChild(head);
  const list = document.createElement("div");
  videos.forEach((v) => {
    const row = document.createElement("label");
    row.style.cssText = "display:block;padding:1px 2px;cursor:pointer";
    row.innerHTML = '<input type="checkbox" class="txpick" data-id="' + escapeHtml(v.id) + '" checked> ' + escapeHtml(v.title);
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

function crawlStatusText() {
  const c = current.crawl;
  if (!c) return "Not crawled yet.";
  if (c.status === "running") return "Crawling " + c.done + "/" + (c.total || "?") + (c.current ? " — " + c.current : "");
  if (c.status === "transcribing") {
    const tr = c.tr || {};
    return "Transcribing " + (tr.done || 0) + "/" + (tr.total || "?") + (tr.current ? " — " + tr.current : "") +
      ". Runs locally; you can close this popup.";
  }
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
  $("crawl").style.display = hasCourse ? "" : "none";
  $("bundle").style.display = hasCourse ? "" : "none";
  if (!hasCourse) { $("crawlbar").textContent = ""; return; }
  const c = current.crawl;
  $("crawl").textContent = !c ? "Crawl course"
    : c.status === "running" ? "Cancel crawl"
    : c.status === "transcribing" ? "Cancel transcript"
    : c.status === "done" ? "Re-crawl course"
    : c.status === "error" ? "Retry crawl"
    : "Resume crawl";
  $("crawlbar").textContent = crawlStatusText();
  $("crawlbar").title = [c && c.error, c && c.transcribeError, c && c.bundleError].filter(Boolean).join("\n");
  $("setup").classList.toggle("attn", !!(c && c.transcribeError));
  const pages = c && c.pages ? c.pages.length : 0;
  $("bundle").disabled = !pages;
  renderVideoPicker();
}

async function refreshCourse() {
  current.tab = await activeTab();
  const m = COURSE_RE.exec(current.tab.url || "");
  current.courseId = m ? m[1] : "";
  current.crawl = current.courseId ? await chrome.runtime.sendMessage({ action: "crawlGet", courseId: current.courseId }) : null;
  current.bundle = current.courseId ? await storedBundle(current.courseId) : null;
  renderCrawl();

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

$("crawl").onclick = async () => {
  const { tab, courseId, crawl } = current;
  if (!courseId) return;
  if (crawl && crawl.status === "running") {
    await chrome.tabs.sendMessage(tab.id, { action: "crawlCancel", courseId }).catch(() => {});
    return status("Cancelling…");
  }
  if (crawl && crawl.status === "transcribing") {
    current.crawl = await chrome.runtime.sendMessage({ action: "transcribeCancel", courseId });
    current.bundle = await storedBundle(courseId);
    renderCrawl();
    return status("Transcript stopped. Bundle keeps what was captured.");
  }
  const partial = crawl && (crawl.status === "cancelled" || crawl.status === "error") && (crawl.pages || []).length > 0;
  const resume = !!partial;
  const skip = resume ? crawl.pages.map((p) => p.source_url).filter(Boolean) : [];
  status(resume ? "Resuming crawl…" : "Crawling… you can close this popup.");
  chrome.tabs
    .sendMessage(tab.id, { action: "crawlStart", courseId, resume, skip })
    .then((r) => { if (r && r.ok === false) fail(r.error); })
    .catch(() => status("No response from the course page — reload the tab, then click Crawl again."));
};

$("tx").onclick = async () => {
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
};

$("bundle").onclick = async () => {
  const c = current.crawl;
  if (!c || !(c.pages || []).length) return status("Crawl the course first.");
  try {
    // The service worker builds the bundle when the crawl (and transcript pass)
    // finishes. Reuse it only when the pack setting matches; otherwise rebuild.
    const withPack = $("pack").checked;
    const stored = await storedBundle(current.courseId);
    let md;
    if (withPack && stored && stored.markdown) {
      md = stored.markdown;
    } else {
      const pack = withPack ? await packText() : "";
      md = HTBundle.bundleMarkdown(c, { pack, transcripts: await cachedTranscripts(c) });
    }
    download(md, slug(c.courseTitle) + "-bundle.md", "text/markdown");
    const tx = (c.transcriptCount || (stored && stored.transcripts) || 0);
    status("Bundle: " + c.pages.length + " pages, " + tx + " transcripts, " + md.length + " chars");
  } catch (e) { fail(e); }
};

// Live progress: the service worker rewrites the crawl key as pages/transcripts arrive.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !current.courseId) return;
  const key = "crawl:" + current.courseId;
  const bkey = "bundle:" + current.courseId;
  if (changes[key]) { current.crawl = changes[key].newValue; renderCrawl(); }
  if (changes[bkey]) { current.bundle = changes[bkey].newValue; renderCrawl(); }
});

$("setup").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("install/index.html") });

$("opt").onclick = () => chrome.runtime.openOptionsPage();

refreshCourse().catch(fail);

