// Microsoft Teams reader. Read-only: never posts, replies, reacts, uploads or
// clicks anything. Runs in two places, both only after the student allows
// Teams in the popup:
//   - the Teams tab (teams.microsoft.com / teams.cloud.microsoft): the open
//     channel's posts and replies, saved as the student scrolls (Teams only
//     draws the posts on screen, so each save merges into the last one);
//   - the SharePoint frame inside the channel's "Shared" tab: the file list.
// Selectors come from config.json ("teams"); nothing reads cookies or tokens.
(function () {
  const text = (el) => ((el && el.textContent) || "").replace(/\s+/g, " ").trim();
  const md = (el, url) => (globalThis.htmlToMd ? globalThis.htmlToMd(el, { baseUrl: url || "" }) : text(el));
  const esc = (s) => String(s || "").replace(/\|/g, "\\|");
  const quote = (s) => '"' + String(s || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

  // "Teams and Channels | <team> | <channel> | Microsoft Teams"
  function channelFromTitle(title, t) {
    const parts = String(title || "").split(t.title_separator).map((s) => s.trim()).filter(Boolean);
    if (parts.length && new RegExp(t.title_app, "i").test(parts[parts.length - 1])) parts.pop();
    if (parts.length < 2) return null;
    return { team: parts[parts.length - 2], channel: parts[parts.length - 1] };
  }

  // One message (post or reply), found by its id suffix.
  // Lines that are only a bullet ("-", "◦") come from empty list items in cards.
  const cleanText = (s) => String(s || "").split("\n").filter((l) => !/^\s*[-–◦•*]?\s*$/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();

  // The channel's name shows up as a label at the start or end of a message
  // (the reply-chain header); it is not part of what was written.
  function stripLabel(s, channel) {
    let lines = String(s || "").split("\n");
    const same = (l) => !!channel && l.trim().toLowerCase() === String(channel).trim().toLowerCase();
    while (lines.length && (same(lines[0]) || !lines[0].trim())) lines.shift();
    while (lines.length && (same(lines[lines.length - 1]) || !lines[lines.length - 1].trim())) lines.pop();
    return lines.join("\n").replace(/\s*see more\s*$/i, "").trim();
  }
  // Teams adds buttons to an attachment ("More actions", "Share"); real files have an extension.
  const fileNames = (names) => Array.from(new Set((names || []).filter((n) => /\.[a-z0-9]{1,6}$/i.test(String(n).trim()) && !/\n|https?:\/\//.test(String(n)))));
  const VIDEO_NAME = /\.(mp4|m4v|mov|webm|mkv|avi|mp3|m4a|wav)$/i;

  // A Teams attachment is a "chiclet": data-tid="file-chiclet-<name>", a title with
  // "<name> <link>", and a small line saying where the file lives (often a lecturer's
  // OneDrive for recordings). Read those, not the text around them. The link stays in
  // local storage for later reading; it is never put in the study file.
  function readFiles(att, prefix) {
    const seen = new Set();
    const out = [];
    att.querySelectorAll("[data-tid^='" + prefix + "']").forEach((n) => {
      const name = n.getAttribute("data-tid").slice(prefix.length).trim();
      if (!name || seen.has(name)) return;
      seen.add(name);
      const url = (/https?:\/\/\S+/.exec(n.getAttribute("title") || "") || [""])[0];
      const spans = Array.from(n.querySelectorAll("span")).map(text).filter((x) => x && x !== name);
      out.push({
        name, url, where: spans.length ? spans[spans.length - 1] : "", host: n.getAttribute("filedomain") || "",
        video: /video/i.test(n.getAttribute("filepreviewtype") || "") || VIDEO_NAME.test(name),
      });
    });
    return out;
  }

  function readMessage(root, mid, t, url, channel) {
    const byId = (prefix) => root.querySelector("[id='" + prefix + mid + "']");
    const body = byId(t.body_prefix);
    const time = byId(t.time_prefix);
    const out = {
      id: mid,
      author: text(byId(t.author_prefix)),
      time: time ? (time.getAttribute("aria-label") || text(time)) : "",
      datetime: time ? time.getAttribute("datetime") || "" : "",
      text: "",
      card: "",
      attachments: [],
      files: [],
    };
    if (body) {
      const copy = body.cloneNode(true);
      (t.strip || []).forEach((sel) => copy.querySelectorAll(sel).forEach((n) => n.remove()));
      const card = copy.querySelector(t.card);
      if (card) {
        // Buttons ("View assignment") are actions, not content.
        const leaves = Array.from(card.querySelectorAll("p,div,span")).filter((n) => !n.children.length && !n.closest("button,[role=button]"));
        out.card = leaves.map(text).filter((x) => x && !/^view\b/i.test(x)).join(" · ") || text(card);
        card.remove();
      }
      out.text = stripLabel(cleanText(md(copy, url)), channel);
    }
    const att = byId(t.attachments_prefix);
    if (att) {
      out.files = readFiles(att, t.chiclet_prefix || "file-chiclet-");
      if (out.files.length) out.attachments = out.files.map((f) => f.name);
      else {
        const names = Array.from(att.querySelectorAll("[aria-label],a,[title]")).map((n) => (n.getAttribute("aria-label") || n.getAttribute("title") || text(n)).trim());
        out.attachments = fileNames(names);
      }
    }
    return out;
  }

  // Every post on screen, oldest first (Teams' own order), with its replies.
  function parsePosts(doc, t, url, channel) {
    const idRe = new RegExp("^" + t.body_prefix + "(\\d+)$");
    return Array.from(doc.querySelectorAll(t.post)).map((root) => {
      const mids = Array.from(root.querySelectorAll("[id^='" + t.body_prefix + "']"))
        .map((el) => (idRe.exec(el.id) || [])[1]).filter(Boolean);
      const rootMid = root.getAttribute(t.post_id_attr) || mids[0];
      if (!rootMid) return null;
      const post = readMessage(root, rootMid, t, url, channel);
      // A "reply" with nothing in it is the thread's own header, not a reply.
      post.replies = mids.filter((m) => m !== rootMid).map((m) => readMessage(root, m, t, url, channel))
        .filter((r) => r.text || r.card || r.attachments.length);
      return post;
    }).filter((p) => p && (p.text || p.card || p.attachments.length || p.replies.length));
  }

  // Teams only draws what is on screen: keep what we saw before, update what changed.
  function mergePosts(old, fresh, max) {
    const byId = new Map((old || []).map((p) => [p.id, p]));
    fresh.forEach((p) => byId.set(p.id, p));
    return Array.from(byId.values()).sort((a, b) => Number(a.id) - Number(b.id)).slice(-(max || 500));
  }

  // --- Shared tab (SharePoint document library) -------------------------
  // "<team> - <channel> - All Documents"
  function libraryFromTitle(title, f) {
    const parts = String(title || "").split(f.title_separator).map((s) => s.trim());
    if (parts.length < 3) return null;
    parts.pop();
    const channel = parts.pop();
    return { team: parts.join(f.title_separator), channel };
  }

  function parseFiles(doc, f) {
    const folder = Array.from(doc.querySelectorAll(f.breadcrumb)).map(text).filter(Boolean);
    const rows = [];
    doc.querySelectorAll(f.row).forEach((row) => {
      const nameCell = row.querySelector(f.name);
      if (!nameCell || row.querySelector("[role=columnheader]")) return;
      const named = nameCell.querySelector("[title]");
      const name = (named ? named.getAttribute("title") : "") || text(nameCell);
      if (!name) return;
      const icons = Array.from(row.querySelectorAll(f.icon)).map((i) => (i.getAttribute("aria-label") || "").toLowerCase());
      const isFolder = icons.some((l) => l.includes(f.folder_icon));
      const mod = row.querySelector(f.modified);
      const ext = isFolder ? "" : ((/\.([a-z0-9]{1,6})$/i.exec(name) || [])[1] || "").toLowerCase();
      rows.push({
        name,
        type: isFolder ? "folder" : ext || "file",
        modified: mod ? (mod.getAttribute("title") || text(mod)) : "",
        by: text(row.querySelector(f.editor)),
      });
    });
    return { folder, rows };
  }

  // --- Markdown -----------------------------------------------------------
  // Posts saved by an older version are not re-read (Teams only draws what is on
  // screen), so tidy them here the same way new ones are tidied.
  function normalizePost(p, channel) {
    const q = Object.assign({}, p);
    q.card = String(p.card || "").replace(/\s*·?\s*View\b[^·]*$/i, "").trim();
    q.text = stripLabel(cleanText(p.text), channel);
    q.attachments = fileNames(p.attachments);
    q.files = p.files || [];
    q.replies = (p.replies || []).map((r) => normalizePost(r, channel)).filter((r) => r.text || r.card || r.attachments.length);
    return q;
  }

  // The Assignments app keeps a task's files in a folder named like the task
  // ("Lab 3: Intro" -> "Lab 3_ Intro"): match them up so the card points at its files.
  const norm = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  function folderOfCard(card, docs) {
    const title = norm(String(card || "").split(" · ")[0]);
    if (!title || !docs) return "";
    const hit = (docs.files || []).find((f) => norm(String(f.folder).split("/").pop()) === title);
    return hit ? hit.folder : "";
  }
  const humanSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

  // A recording shared in a post: its transcript (Teams' own, read from the recording page) or why there is none.
  function videoMarkdown(f, videos) {
    const rec = videos && videos[f.name];
    const head = "Video: " + f.name + (f.where ? " (" + f.where + ")" : "");
    if (rec && rec.lines && rec.lines.length) {
      return [head + " — transcript below", "", "**Transcript** (made by Teams itself, so names and Arabic speech can be rough; times are minutes:seconds):", "", rec.lines.join("\n"), ""]
        .concat(rec.note ? ["_" + rec.note + "_", ""] : []);
    }
    return [head + " — not transcribed" + (rec && (rec.error || rec.note) ? ": " + (rec.error || rec.note) : " yet"), ""];
  }

  function postMarkdown(p, reply, docs, videos) {
    const head = (reply ? "#### ↳ " : "### ") + (p.author || "Unknown") + (p.time ? " · " + p.time : "");
    const lines = [head, ""];
    if (p.card) {
      lines.push((/assignment/i.test(p.author) ? "**Assignment:** " : "**Card:** ") + p.card, "");
      const folder = folderOfCard(p.card, docs);
      if (folder) lines.push("Files for this assignment are in **" + folder.split("/").join(" / ") + "** (see Shared files below).", "");
    }
    if (p.text) lines.push(p.text, "");
    if (p.attachments.length) lines.push("Attached: " + p.attachments.join(", "), "");
    (p.files || []).filter((f) => f.video).forEach((f) => lines.push(...videoMarkdown(f, videos)));
    (p.replies || []).forEach((r) => lines.push(...postMarkdown(r, true, docs, videos)));
    return lines;
  }

  // Recordings shared in posts plus video files found in the team's folders.
  function countVideos(posts, docFiles) {
    const names = new Set();
    const add = (list) => (list || []).forEach((p) => { (p.files || []).filter((f) => f.video).forEach((f) => names.add(f.name)); add(p.replies); });
    add(posts);
    (docFiles || []).filter((f) => /^video/.test(f.note || "")).forEach((f) => names.add(f.name));
    return names.size;
  }

  function teamMarkdown(cap, libraries, capturedAt, docs, videos) {
    const at = capturedAt || new Date().toISOString();
    const posts = ((cap && cap.posts) || []).map((p) => normalizePost(p, cap && cap.channel));
    const libs = libraries || [];
    const docFiles = (docs && docs.files) || [];
    const fileCount = docFiles.length || libs.reduce((n, l) => n + l.rows.length, 0);
    const out = [
      "---",
      "type: teams-channel",
      "source_url: " + ((cap && cap.url) || ""),
      "captured_at: " + at,
      "team: " + quote(cap && cap.team),
      "channel: " + quote(cap && cap.channel),
      "posts: " + posts.length,
      "files: " + fileCount,
      "videos: " + countVideos(posts, docFiles),
      "transcripts: " + Object.values(videos || {}).filter((v) => v && v.lines && v.lines.length).length,
      "---",
      "",
      "# Teams: " + ((cap && cap.team) || "Team") + " · " + ((cap && cap.channel) || "Channel"),
      "",
      "> From Microsoft Teams, as the student saw it on " + at.slice(0, 10) + ". Times like \"Yesterday\" or \"Monday\" are relative to that date. " +
        "Posts carry lecturers' and classmates' names: use them only to study, never to share.",
      "",
      "## Posts (oldest first)",
      "",
    ];
    if (!posts.length) out.push("_No posts captured yet. Open the channel's Posts tab and scroll through it, then copy again._", "");
    posts.forEach((p) => out.push(...postMarkdown(p, false, docs, videos)));
    out.push("## Shared files", "");
    if (docFiles.length) {
      const byFolder = new Map();
      docFiles.forEach((f) => { if (!byFolder.has(f.folder)) byFolder.set(f.folder, []); byFolder.get(f.folder).push(f); });
      byFolder.forEach((list, folder) => {
        out.push("### " + folder.split("/").join(" / "), "");
        list.forEach((f) => {
          out.push("#### " + f.name + " (" + humanSize(f.size || 0) + (f.modified ? ", modified " + String(f.modified).slice(0, 10) : "") + ")", "");
          out.push(f.text ? f.text : "_" + (f.note || "not read") + "_", "");
        });
      });
      (docs.notes || []).forEach((n) => out.push("_" + n + "_", ""));
    } else if (!libs.length) out.push("_No file list captured yet. Open the channel's Shared tab once, then copy again._", "");
    if (!docFiles.length) libs.forEach((l) => {
      out.push("### " + (l.folder.length ? l.folder.join(" / ") : "Files"), "");
      if (!l.rows.length) { out.push("_Empty folder._", ""); return; }
      out.push("| Name | Type | Modified | By |", "|---|---|---|---|");
      l.rows.forEach((r) => out.push("| " + [esc(r.name), esc(r.type), esc(r.modified), esc(r.by)].join(" | ") + " |"));
      out.push("");
    });
    if (docFiles.some((f) => /^video/.test(f.note || ""))) out.push("_Videos are listed but not transcribed yet._", "");
    return out.join("\n");
  }

  // --- SharePoint files: the channel's folder, class files, assignment files ----
  // Read through SharePoint's own REST address with the student's session (the
  // browser attaches it; nothing is read or kept). One request at a time, paced.
  // "Student Work" and every library not on the allow-list are never opened.
  const spQuote = (p) => "'" + String(p).replace(/'/g, "''") + "'";

  // ctx: site, channel, sp (config), getJson(path), getBytes(serverUrl, range), sleep(ms),
  //      shouldStop() (may be async), onProgress(files), fileText(bytes, name).
  async function walkSharePoint(ctx) {
    const { site, channel, sp } = ctx;
    const notes = [];
    const wait = () => ctx.sleep(sp.delay_ms);
    let stopped = false;
    const stop = async () => { if (!stopped && (await ctx.shouldStop())) stopped = true; return stopped; };

    const libs = (await ctx.getJson(site + "/_api/web/lists?$filter=BaseTemplate eq 101&$expand=RootFolder&$select=Title,RootFolder/ServerRelativeUrl")).value || [];
    const roots = [];
    libs.forEach((l) => {
      const root = l.RootFolder && l.RootFolder.ServerRelativeUrl;
      if (!root || (sp.skip_libraries || []).includes(l.Title)) return;
      if (l.Title === sp.channel_library) roots.push({ lib: l.Title, folder: root + "/" + channel });
      else if ((sp.read_libraries || []).includes(l.Title)) roots.push({ lib: l.Title, folder: root });
    });
    // The channel's own folder first, then class files.
    roots.sort((x, y) => (y.lib === sp.channel_library) - (x.lib === sp.channel_library));
    if (!roots.length) notes.push("No readable file library was found on this team's site.");

    // 1) List: folders and file names only, so the total is known before reading.
    const entries = [];
    const progress = (p) => { if (ctx.onProgress) ctx.onProgress(p); };

    async function list(folder, lib, depth) {
      if (await stop()) return;
      if (entries.length >= sp.max_files) { if (!notes.some((n) => /limit/.test(n))) notes.push("Stopped at the limit of " + sp.max_files + " files; the rest are not listed."); return; }
      await wait();
      let subs, fl;
      try {
        subs = await ctx.getJson(site + "/_api/web/GetFolderByServerRelativeUrl(" + spQuote(folder) + ")/Folders?$select=Name,ServerRelativeUrl");
        await wait();
        fl = await ctx.getJson(site + "/_api/web/GetFolderByServerRelativeUrl(" + spQuote(folder) + ")/Files?$select=Name,ServerRelativeUrl,Length,TimeLastModified");
      } catch (e) {
        notes.push("Could not open " + folder.replace(site + "/", "") + ": " + ((e && e.message) || e));
        return;
      }
      for (const x of fl.value || []) {
        if (entries.length >= sp.max_files) break;
        entries.push({ lib, folder: folder.replace(site + "/", ""), name: x.Name, size: Number(x.Length) || 0, modified: x.TimeLastModified || "", url: x.ServerRelativeUrl });
      }
      progress({ phase: "list", found: entries.length });
      if (depth >= sp.max_depth) return;
      for (const sub of subs.value || []) {
        if ((sp.skip_folders || []).includes(sub.Name)) continue;
        await list(sub.ServerRelativeUrl, lib, depth + 1);
      }
    }

    // 2) Read: one file at a time, paced.
    async function readOne(entry) {
      const kind = globalThis.HTFileText ? HTFileText.kindOf(entry.name) : "";
      if (!kind || kind === "video" || kind === "picture") {
        entry.note = kind === "video" ? "video: not transcribed yet" : kind === "picture" ? "picture: not read" : "type not read";
        return;
      }
      const isCsv = /\.csv$/i.test(entry.name);
      if (!isCsv && entry.size > sp.max_bytes) { entry.note = "larger than " + Math.round(sp.max_bytes / 1048576) + " MB: open it in Teams"; return; }
      await wait();
      const bytes = await ctx.getBytes(entry.url, isCsv ? "bytes=0-" + (sp.csv_bytes - 1) : "");
      const r = await ctx.fileText(bytes, entry.name);
      if (r.text) entry.text = r.text; else entry.note = r.note || "text could not be extracted";
    }

    for (const root of roots) await list(root.folder, root.lib, 0);
    const total = entries.length;
    const files = [];
    progress({ phase: "read", done: 0, total });
    // A file that takes too long is skipped, never waited on forever.
    const timeBox = (promise, ms) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { timeout: true })), ms);
      promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
    });
    for (const entry of entries) {
      if (await stop()) { entry.note = "not read: the capture was stopped"; files.push(entry); delete entry.url; continue; }
      // Say which file is being opened before opening it, so a slow one is visible.
      progress({ phase: "read", done: files.length, total, current: entry.name, size: entry.size });
      try { await timeBox(readOne(entry), sp.file_timeout_ms || 45000); }
      catch (e) { entry.note = e && e.timeout ? "skipped: took too long to read, open it in Teams" : "could not be downloaded: " + ((e && e.message) || e); delete entry.text; }
      delete entry.url;
      files.push(entry);
      progress({ phase: "read", done: files.length, total });
      if (ctx.onPartial && files.length % 8 === 0) await ctx.onPartial(files.slice(), notes.slice());
    }
    if (stopped) notes.push("Stopped before every file was read.");
    return { files, notes, stopped };
  }

  // --- Full history --------------------------------------------------------
  // Teams draws only the posts near the viewport. Scroll up in paced steps until
  // no older post appears, merging what each step shows. Human pace, cancellable.
  function scrollBox(doc, t) {
    const first = doc.querySelector(t.post);
    for (let el = first && first.parentElement; el; el = el.parentElement) {
      const st = doc.defaultView ? doc.defaultView.getComputedStyle(el) : null;
      const scrolls = st && /(auto|scroll)/.test(st.overflowY);
      if (scrolls || el.scrollHeight > el.clientHeight + 20) return el;
    }
    return null;
  }

  // opts: delayMs (pace), maxSteps (safety cap), shouldStop(), onStep(posts, step).
  // Resolves with every post found, oldest first. With no scroll box it reads once.
  async function loadHistory(doc, t, url, opts) {
    const o = Object.assign({ delayMs: 1500, maxSteps: 200, shouldStop: () => false, isHidden: () => false, onStep: () => {}, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }, opts || {});
    let posts = parsePosts(doc, t, url, (channelFromTitle(doc.title, t) || {}).channel);
    o.onStep(posts, 0);
    const box = scrollBox(doc, t);
    if (!box) return { posts, stopped: "no-scroll-box", steps: 0 };
    let quiet = 0;
    let step = 0;
    while (step < o.maxSteps) {
      if (o.shouldStop()) return { posts, stopped: "cancelled", steps: step };
      const before = new Set(posts.map((p) => p.id));
      const atTop = box.scrollTop <= 0;
      if (atTop && quiet >= 2) return { posts, stopped: "top", steps: step };
      box.scrollTop = Math.max(0, box.scrollTop - Math.max(200, box.clientHeight * 0.8));
      await o.sleep(o.delayMs);
      step++;
      posts = mergePosts(posts, parsePosts(doc, t, url, (channelFromTitle(doc.title, t) || {}).channel), t.max_posts);
      const grew = posts.some((p) => !before.has(p.id));
      // Teams stops loading older posts in a background tab: that is not "the top".
      quiet = grew ? 0 : (o.isHidden() ? quiet : quiet + 1);
      o.onStep(posts, step);
    }
    return { posts, stopped: "max-steps", steps: step };
  }

  // --- Storage ------------------------------------------------------------
  const keyOf = (team, channel) => (String(team) + "|" + String(channel)).toLowerCase();
  const POSTS = "teams:";
  const FILES = "teamsfiles:";
  const DOCS = "teamsdocs:";          // the SharePoint walk (files with text)
  const DOCSTATE = "teamdocs:";       // progress of that walk
  const CANCEL = "teamcancel:";
  const VIDEOS = "teamvideo:";        // transcripts of recordings shared in posts: { <file name>: { lines, note, error, at } }

  async function loadCaptures(team, channel) {
    const all = await chrome.storage.local.get(null);
    const k = keyOf(team, channel);
    const libs = Object.keys(all).filter((key) => key.startsWith(FILES + k + "|")).map((key) => all[key])
      .sort((a, b) => a.folder.join("/").localeCompare(b.folder.join("/")));
    return { cap: all[POSTS + k] || { team, channel, posts: [] }, libs, docs: all[DOCS + k] || null, videos: all[VIDEOS + k] || {} };
  }

  async function config() {
    try {
      const s = await chrome.storage.local.get("auto-update:config");
      const c = s["auto-update:config"] && s["auto-update:config"].config;
      if (c && c.teams) return c;
    } catch (e) { /* fall through */ }
    return chrome.runtime.sendMessage({ action: "configGet" });
  }

  // --- One percent for the whole capture (shared by the page card, badge and popup) ---
  // History has no known end, so its share (0-40 %) fills as the scroll goes on and
  // is an estimate; file listing is 40-45 %; reading the files is the exact part.
  const SHARE_HISTORY = 40;
  const SHARE_LIST = 45;
  function progressOf(p) {
    if (p.phase === "history") { const n = Math.max(0, p.steps || 0); return Math.round(SHARE_HISTORY * n / (n + 6)); }
    if (p.phase === "list") { const f = Math.max(0, p.found || 0); return Math.round(SHARE_HISTORY + (SHARE_LIST - SHARE_HISTORY) * f / (f + 10)); }
    if (p.phase === "read") return p.total ? Math.min(99, Math.round(SHARE_LIST + (100 - SHARE_LIST) * (p.done || 0) / p.total)) : SHARE_LIST;
    return 100;
  }
  function detailOf(p) {
    if (p.phase === "history") return "Channel history: " + (p.posts || 0) + " post" + (p.posts === 1 ? "" : "s") + " so far";
    if (p.phase === "list") return "Listing shared files" + (p.found ? ": " + p.found + " found" : "");
    if (p.phase === "read") {
      const eta = globalThis.HTProgress && p.done ? ", " + HTProgress.label(HTProgress.secondsLeft(p.startedAt, p.done, p.total)) : "";
      const cur = p.current ? ": " + (p.current.length > 34 ? p.current.slice(0, 31) + "…" : p.current) + (p.size > 1048576 ? " (" + (p.size / 1048576).toFixed(0) + " MB)" : "") : "";
      return "File " + Math.min(p.total || 0, (p.done || 0) + 1) + " of " + (p.total || 0) + cur + eta;
    }
    return "";
  }

  const api = { recordingsIn, progressOf, detailOf, channelFromTitle, parsePosts, mergePosts, loadHistory, walkSharePoint, folderOfCard, libraryFromTitle, parseFiles, teamMarkdown, keyOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.HTUTeams = api;

  // --- Live page ----------------------------------------------------------
  if (typeof document === "undefined" || typeof chrome === "undefined" || !chrome.storage || globalThis.__htuTeamsLive) return;
  globalThis.__htuTeamsLive = true;

  let cfg = null;
  let last = "";
  async function saveNow() {
    if (!cfg) return;
    const t = cfg.teams;
    if (/sharepoint\.com$/i.test(location.hostname)) {
      const lib = libraryFromTitle(document.title, t.files);
      if (!lib) return;
      const files = parseFiles(document, t.files);
      const sig = JSON.stringify(files);
      if (!files.rows.length || sig === last) return;
      last = sig;
      const key = FILES + keyOf(lib.team, lib.channel) + "|" + files.folder.join("/").toLowerCase();
      await chrome.storage.local.set({ [key]: Object.assign({}, lib, files, { url: location.href, savedAt: new Date().toISOString() }) });
      return;
    }
    const ch = channelFromTitle(document.title, t);
    if (!ch) return;
    const posts = parsePosts(document, t, location.href);
    const sig = ch.team + ch.channel + posts.map((p) => p.id + ":" + p.replies.length + ":" + p.text.length).join(",");
    if (!posts.length || sig === last) return;
    last = sig;
    const key = POSTS + keyOf(ch.team, ch.channel);
    const prev = (await chrome.storage.local.get(key))[key];
    await chrome.storage.local.set({ [key]: Object.assign({}, ch, {
      url: location.href, posts: mergePosts(prev && prev.posts, posts, t.max_posts), savedAt: new Date().toISOString(),
    }) });
  }

  // Teams is a single-page app: watch the page, save shortly after it settles.
  let timer = 0;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => saveNow().catch(() => {}), (cfg && cfg.teams.save_delay_ms) || 1500); };

  // --- Whole team capture, started by the student (like a course) -------------
  // One state per team (teamcrawl:<key>) drives everything the student sees: the
  // card on the page, the icon badge and the popup. History 0-40 %, listing the
  // shared files 40-45 %, reading them 45-100 %.
  const stateKeyOf = (ch) => "teamcrawl:" + keyOf(ch.team, ch.channel);
  const GODOCS = (k) => DOCS + k;
  const GO = "teamgo:";               // "open the Shared tab and read the files now" (top frame -> SharePoint frame)
  let cancelAsked = false;
  let running = false;
  let startedFor = "";
  const extVersion = () => (chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const tell = (msg) => { try { chrome.runtime.sendMessage(msg).catch(() => {}); } catch (e) { /* worker asleep */ } };

  async function runCapture(ch, force) {
    if (running) return { status: "running" };
    running = true;
    cancelAsked = false;
    const t = cfg.teams;
    const k = keyOf(ch.team, ch.channel);
    const key = stateKeyOf(ch);
    const pkey = POSTS + k;
    const startedAtMs = Date.now();
    let st = {
      team: ch.team, channel: ch.channel, status: "running", startedAt: new Date(startedAtMs).toISOString(), extVersion: extVersion(),
      phase: "history", percent: 0, detail: "Starting", posts: 0, files: 0, done: 0, total: 0, error: "",
    };
    const publish = async (patch) => {
      st = Object.assign(st, patch, { updatedAt: new Date().toISOString() });
      await chrome.storage.local.set({ [key]: st }).catch(() => {});
      if (st.status === "running" && globalThis.HTPageBar) {
        HTPageBar.show(st.percent, "CourseLens is reading", st.detail);
        HTPageBar.button("Stop", () => stopTeam(ch));
      }
      tell({ action: "teamsBadge", percent: st.percent, status: st.status, team: ch.team });
    };
    const finish = async (status, patch) => {
      await publish(Object.assign({ status, phase: "end" }, patch || {}));
      if (globalThis.HTPageBar) {
        if (status === "done") HTPageBar.end(100, "Team ready", "Click the CourseLens icon to copy it.");
        else if (status === "cancelled") offerTeam("Capture stopped", "What was read is saved.", "Continue");
        else HTPageBar.end(st.percent, "Capture stopped", "Open CourseLens to see why.");
      }
      running = false;
      return { status };
    };

    try {
      // 1) The channel's posts, oldest included.
      const prev = (await chrome.storage.local.get(pkey))[pkey];
      let posts = (prev && prev.posts) || [];
      await publish({ posts: posts.length, detail: "Reading channel history" });
      const result = await loadHistory(document, t, location.href, {
        delayMs: (t.scroll && t.scroll.delay_ms) || 1500,
        maxSteps: (t.scroll && t.scroll.max_steps) || 200,
        shouldStop: () => cancelAsked,
        isHidden: () => document.hidden,
        onStep: (found, step) => {
          posts = mergePosts(posts, found, t.max_posts);
          publish({ phase: "history", posts: posts.length, percent: progressOf({ phase: "history", steps: step || 1 }),
            detail: detailOf({ phase: "history", posts: posts.length }) + (document.hidden ? " (keep this tab in front to go faster)" : "") });
        },
      });
      posts = mergePosts(prev && prev.posts, posts, t.max_posts);
      await chrome.storage.local.set({ [pkey]: Object.assign({}, ch, { url: location.href, posts, savedAt: new Date().toISOString() }) });
      if (cancelAsked || result.stopped === "cancelled") return await finish("cancelled", { posts: posts.length, stopped: "cancelled" });
      // 1b) Recordings shared in the posts: read the transcript Teams already made for each.
      const vr = await readRecordings(ch, posts, publish);
      if (cancelAsked || (vr && vr.cancelled)) return await finish("cancelled", { posts: posts.length, stopped: "cancelled" });
      await publish({ posts: posts.length, percent: progressOf({ phase: "list", found: 0 }), phase: "list", detail: detailOf({ phase: "list", found: 0 }) });

      // 2) The team's files, read in the Shared tab's SharePoint frame.
      const ds = await readSharedFiles(ch, force, publish);
      if (ds && ds.status === "cancelled") return await finish("cancelled", { files: ds.files || 0 });
      return await finish("done", {
        percent: 100, files: (ds && ds.files) || 0, detail: "Team ready",
        filesNote: ds && ds.status === "error" ? "Files could not be read: " + (ds.error || "unknown error") : (ds && ds.note) || "",
      });
    } catch (e) {
      return await finish("error", { error: (e && e.message) || String(e) });
    }
  }

  function stopTeam(ch) {
    cancelAsked = true;
    chrome.storage.local.set({ [CANCEL + keyOf(ch.team, ch.channel)]: Date.now() }).catch(() => {});
  }
  // The press reads the channel that is open now, not the one the card was made on.
  function offerTeam(title, detail, label) {
    if (!globalThis.HTPageBar) return;
    HTPageBar.offer(title, detail, label, () => {
      const ch = channelFromTitle(document.title, cfg.teams);
      if (!ch || running) return;
      startedFor = keyOf(ch.team, ch.channel);
      runCapture(ch, true).catch(() => {});
    });
  }

  // Every recording attached to a post (oldest first, at most max_videos). One at a time:
  // the service worker opens each in the student's own browser and closes it again.
  function recordingsIn(posts, max) {
    const seen = new Map();
    const walk = (list) => (list || []).forEach((p) => { (p.files || []).filter((f) => f.video && f.url && !seen.has(f.name)).forEach((f) => seen.set(f.name, f)); walk(p.replies); });
    walk(posts);
    return Array.from(seen.values()).slice(0, max || 6);
  }

  async function readRecordings(ch, posts, publish) {
    const v = cfg.teams.video;
    if (!v || !(cfg.teams.video_hosts || []).length) return null;
    const k = keyOf(ch.team, ch.channel);
    const todo = recordingsIn(posts, v.max_videos);
    if (!todo.length) return null;
    const store = (await chrome.storage.local.get(VIDEOS + k))[VIDEOS + k] || {};
    for (let i = 0; i < todo.length; i++) {
      if (cancelAsked) return { cancelled: true };
      const f = todo[i];
      if (store[f.name] && store[f.name].lines && store[f.name].lines.length) continue; // a transcript does not change: keep it
      await publish({ phase: "video", percent: progressOf({ phase: "list", found: 0 }) - 1, detail: "Reading the transcript of recording " + (i + 1) + " of " + todo.length + ": " + (f.name.length > 30 ? f.name.slice(0, 27) + "…" : f.name) });
      let r;
      try { r = await chrome.runtime.sendMessage({ action: "teamsVideo", url: f.url }); } catch (e) { r = { ok: false, error: (e && e.message) || "no answer" }; }
      store[f.name] = r && r.ok
        ? { lines: r.lines || [], note: r.note || "", at: new Date().toISOString() }
        : { lines: [], error: (r && r.error) || "could not be opened", at: new Date().toISOString() };
      await chrome.storage.local.set({ [VIDEOS + k]: store }).catch(() => {});
    }
    return { count: todo.length };
  }

  // Opens the Shared tab (so its SharePoint frame loads), mirrors that frame's
  // progress, then goes back to the tab the student was on.
  async function readSharedFiles(ch, force, publish) {
    const t = cfg.teams;
    const sp = t.sharepoint;
    if (!sp) return null;
    const k = keyOf(ch.team, ch.channel);
    const dkey = DOCSTATE + k;
    const before = (await chrome.storage.local.get(dkey))[dkey] || null;
    const auto = t.auto || {};
    if (!force && !HTAutoRule.shouldAutoStart(before, true, auto.skip_if_fresh_hours, Date.now(), extVersion())) return before && { status: "done", files: before.files || 0, note: "" };
    const tabs = Array.from(document.querySelectorAll(sp.tab_selector));
    const shared = tabs.find((el) => !/content-flex/.test(el.getAttribute("data-tid") || "") && new RegExp(sp.shared_tab_text, "i").test(text(el)) && text(el).length <= 20);
    if (!shared) return { status: "done", files: 0, note: "The Shared tab was not found, so files were not read." };
    const goAt = Date.now();
    await chrome.storage.local.set({ [GO + k]: goAt });
    shared.click();
    const giveUp = goAt + (sp.wait_ms || 600000);
    const noFrame = goAt + (sp.frame_wait_ms || 60000);
    let ds = null;
    while (Date.now() < giveUp) {
      if (cancelAsked) break;
      await sleep(sp.poll_ms || 1000);
      const cur = (await chrome.storage.local.get(dkey))[dkey];
      ds = cur && cur.goAt === goAt ? cur : null;
      if (!ds) { if (Date.now() > noFrame) { ds = { status: "done", files: 0, note: "The Shared tab did not load, so files were not read." }; break; } continue; }
      if (ds.status !== "running") break;
      // A frame that has said nothing for a long time is stuck (a huge file): keep what it saved and go on.
      if (Date.now() - (Date.parse(ds.updatedAt || "") || goAt) > (sp.stall_ms || 90000)) {
        await chrome.storage.local.set({ [CANCEL + k]: Date.now() });
        const docs = (await chrome.storage.local.get(GODOCS(k)))[GODOCS(k)];
        ds = { status: "done", files: (docs && docs.files && docs.files.length) || ds.done || 0, note: "File reading stopped answering" + (ds.current ? " at " + ds.current : "") + "; the files read before that are included and the rest were skipped." };
        break;
      }
      const p = { phase: ds.phase || "list", found: ds.found || 0, done: ds.done || 0, total: ds.total || 0, current: ds.current || "", size: ds.size || 0 };
      const eta = p.phase === "read" && ds.readStartedAt ? { startedAt: ds.readStartedAt } : {};
      await publish({ phase: p.phase, files: p.total || p.found, done: p.done, total: p.total, percent: progressOf(p), detail: detailOf(Object.assign(p, eta)) });
    }
    if (cancelAsked) ds = { status: "cancelled", files: (ds && ds.files) || 0 };
    const posts = document.querySelector('[data-tid="' + sp.posts_tab_tid + '"]');
    if (posts) posts.click();
    return ds;
  }

  // --- The Shared tab's frame (SharePoint): read the team's files ---------------
  const pageFetch = (...a) => (typeof content !== "undefined" && content && typeof content.fetch === "function") ? content.fetch(...a) : fetch(...a);
  let docsRunning = false;

  async function captureSharePoint() {
    const t = cfg.teams;
    const sp = t.sharepoint;
    const lib = sp && libraryFromTitle(document.title, t.files);
    const m = /^(\/(?:sites|teams)\/[^/]+)/.exec(location.pathname);
    if (!lib || !m || docsRunning) return;
    const site = m[1];
    const k = keyOf(lib.team, lib.channel);
    const stateKey = DOCSTATE + k;
    const status = (await chrome.storage.local.get(stateKey))[stateKey] || null;
    // Files are read only when the top frame asks for it (a fresh, unseen request).
    const goAt = (await chrome.storage.local.get(GO + k))[GO + k] || 0;
    const asked = !!goAt && Date.now() - goAt < 120000 && !(status && status.goAt === goAt);
    if (!asked) return;
    // A Stop pressed after the request counts, even before this frame started.
    const stopAsked = async () => { const c = (await chrome.storage.local.get(CANCEL + k))[CANCEL + k]; return !!c && c >= goAt; };
    if (await stopAsked()) return;
    docsRunning = true;
    const startedAt = new Date().toISOString();
    let extra = {};
    const state = (st, more) => Object.assign({ team: lib.team, channel: lib.channel, status: st, startedAt, goAt: asked ? goAt : 0, updatedAt: new Date().toISOString(), extVersion: extVersion() }, extra, more || {});
    await chrome.storage.local.set({ [stateKey]: state("running", { phase: "list", found: 0, files: 0 }) });
    const json = async (path) => {
      const r = await pageFetch(location.origin + path, { credentials: "same-origin", headers: { Accept: "application/json;odata=nometadata" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    };
    const bytes = async (serverUrl, range) => {
      const headers = range ? { Range: range } : {};
      const r = await pageFetch(location.origin + site + "/_api/web/GetFileByServerRelativeUrl(" + spQuote(serverUrl) + ")/$value", { credentials: "same-origin", headers });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const buf = await r.arrayBuffer();
      return new Uint8Array(buf);
    };
    try {
      const res = await walkSharePoint({
        site, channel: lib.channel, sp,
        getJson: json, getBytes: bytes,
        sleep,
        shouldStop: stopAsked,
        onProgress: (p) => {
          if (p.phase === "read" && !extra.readStartedAt) extra = Object.assign({}, extra, { readStartedAt: Date.now() });
          chrome.storage.local.set({ [stateKey]: state("running", { phase: p.phase, found: p.found || 0, done: p.done || 0, total: p.total || 0, files: p.total || p.found || 0, current: p.current || "", size: p.size || 0 }) }).catch(() => {});
        },
        // Keep what is read so far, so a frame that later hangs does not lose it.
        onPartial: (files, notes) => chrome.storage.local.set({ [DOCS + k]: { team: lib.team, channel: lib.channel, site, files, notes: notes.concat("Capture not finished: later files may be missing."), savedAt: new Date().toISOString(), partial: true } }).catch(() => {}),
        fileText: (b, name) => HTFileText.fileText(b, name, { csvRows: sp.csv_rows, textChars: sp.text_chars }),
      });
      await chrome.storage.local.set({
        [DOCS + k]: { team: lib.team, channel: lib.channel, site, files: res.files, notes: res.notes, savedAt: new Date().toISOString() },
        [stateKey]: state(res.stopped ? "cancelled" : "done", { files: res.files.length, phase: "end" }),
      });
    } catch (e) {
      await chrome.storage.local.set({ [stateKey]: state("error", { error: (e && e.message) || String(e) }) });
    } finally {
      docsRunning = false;
    }
  }

  // Open a team's channel: offer to read it, unless it was read recently.
  async function autoStart() {
    if (!cfg || window.top !== window || running) return;
    const ch = channelFromTitle(document.title, cfg.teams);
    if (!ch) { startedFor = ""; if (globalThis.HTPageBar) HTPageBar.dismiss(); return; }
    const pageKey = keyOf(ch.team, ch.channel);
    if (startedFor === pageKey) return;
    startedFor = pageKey; // decide once per visit, not on every page change
    if (globalThis.HTPageBar) HTPageBar.dismiss();
    const auto = cfg.teams.auto || {};
    const key = stateKeyOf(ch);
    const status = (await chrome.storage.local.get(key))[key] || null;
    const stopped = !!status && status.status === "cancelled";
    if (!stopped && !HTAutoRule.shouldAutoStart(status, !!auto.crawl_on_team_open, auto.skip_if_fresh_hours, Date.now(), extVersion())) return;
    offerTeam("CourseLens", "Ready to read this team's posts and files.", stopped ? "Continue" : "Start");
  }

  config().then((c) => {
    if (!c || !c.teams) return;
    cfg = c;
    schedule();
    if (/sharepoint\.com$/i.test(location.hostname)) {
      // The frame's title can arrive a little after load (and, inside a folder, it differs):
      // keep checking for a while instead of giving up after one look, or the top frame waits a minute.
      const whenReady = async () => {
        for (let i = 0; i < 40; i++) {
          if (libraryFromTitle(document.title, cfg.teams.files)) { await captureSharePoint().catch(() => {}); return; }
          await sleep(500);
        }
      };
      whenReady();
      // The top frame can ask again while this frame stays loaded.
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && Object.keys(changes).some((x) => x.startsWith(GO))) captureSharePoint().catch(() => {});
      });
      return;
    }
    autoStart();
    // Teams redraws constantly: look at the page at most every few seconds, and
    // leave the posts alone while a capture is reading them anyway.
    let waiting = 0;
    const tick = () => { waiting = 0; autoStart(); if (!running) schedule(); };
    new MutationObserver(() => { if (!waiting) waiting = setTimeout(tick, 2500); }).observe(document.documentElement, { childList: true, subtree: true });
  }).catch(() => {});

  // The popup asks the Teams tab (top frame) for the channel, its capture state, or to stop/continue.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || window.top !== window) return;
    const here = () => (cfg ? channelFromTitle(document.title, cfg.teams) : null);
    if (msg.action === "teamsCancel") {
      cancelAsked = true;
      const ch = here();
      if (ch) {
        chrome.storage.local.set({ [CANCEL + keyOf(ch.team, ch.channel)]: Date.now() }).catch(() => {});
        // Nothing running in this tab means the stored "running" is left over from a closed tab: clear it.
        if (!running) {
          const key = stateKeyOf(ch);
          chrome.storage.local.get(key).then((o) => { const s = o[key]; if (s && s.status === "running") chrome.storage.local.set({ [key]: Object.assign({}, s, { status: "cancelled", updatedAt: new Date().toISOString() }) }); }).catch(() => {});
          tell({ action: "teamsBadge", percent: 0, status: "cancelled" });
        }
      }
      reply({ ok: true });
      return;
    }
    if (msg.action === "teamsStart") {
      const ch = here();
      if (!ch) { reply({ ok: false, error: "Open a team's channel in Teams (the Posts tab), then try again." }); return; }
      if (running) { reply({ ok: true, already: true }); return; }
      startedFor = keyOf(ch.team, ch.channel);
      runCapture(ch, true).catch(() => {});
      reply({ ok: true });
      return;
    }
    if (msg.action === "teamsStatus") {
      (async () => {
        if (!cfg) cfg = await config();
        const ch = here();
        if (!ch) return { ok: false };
        const key = stateKeyOf(ch);
        const state = (await chrome.storage.local.get(key))[key] || null;
        return { ok: true, team: ch.team, channel: ch.channel, key, state, running };
      })().then(reply, (e) => reply({ ok: false, error: (e && e.message) || String(e) }));
      return true;
    }
    if (msg.action !== "teamsMarkdown") return;
    (async () => {
      if (!cfg) cfg = await config();
      await saveNow();
      const ch = here();
      if (!ch) return { error: "Open a team's channel in Teams (the Posts tab), then try again." };
      const { cap, libs, docs, videos } = await loadCaptures(ch.team, ch.channel);
      cap.url = cap.url || location.href;
      const key = stateKeyOf(ch);
      const st = (await chrome.storage.local.get(key))[key] || {};
      return {
        md: teamMarkdown(cap, libs, undefined, docs, videos), team: ch.team, channel: ch.channel,
        posts: cap.posts.length, files: docs ? docs.files.length : libs.reduce((n, l) => n + l.rows.length, 0),
        status: running ? "running" : (st.status || "none"), stopped: st.stopped || "",
      };
    })().then(reply, (e) => reply({ error: (e && e.message) || String(e) }));
    return true;
  });
})();
