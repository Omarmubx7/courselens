// Course crawler (runs in the content script of the course page).
// Same-origin fetches use the student's own session; strictly sequential with a delay.
// Pure orchestration is exposed as CourseLens.crawlCourse for tests.
(function () {
  const dbg = (event, data) => { if (globalThis.HTDebug) HTDebug.log(event, data); };
  if (globalThis.HTDebug) HTDebug.start("course tab");
  const BASE = (location.origin && /https?:/.test(location.origin)) ? location.origin : "https://elearning.htu.edu.jo";
  // In a hidden tab the browser slows page timers to about one a minute, which
  // looks frozen: there the background does the waiting.
  const sleep = (ms) => {
    const timer = () => new Promise((r) => setTimeout(r, ms));
    if (!ms || typeof document === "undefined" || document.visibilityState !== "hidden") return timer();
    return chrome.runtime.sendMessage({ action: "wait", ms }).then((r) => (r && r.ok ? undefined : timer()), timer);
  };
  // Firefox runs content-script fetch() as the extension; content.fetch() runs
  // it as the page, so the student's own session applies exactly as in Chrome.
  // Moodle "URL" activities redirect to outside sites; fetching that redirect
  // fails (cross-origin). forceview=1 makes Moodle show its page with the link;
  // redirect=0 alone is ignored when the activity is set to "Open".
  const isLink = (url) => /\/mod\/url\/view\.php\?/.test(url);
  const noRedirect = (url) => (isLink(url) && !/[?&]forceview=/.test(url) ? url + "&redirect=0&forceview=1" : url);
  // Detected from the extension's own address, not from content.fetch: some
  // Firefox builds lack content.fetch, and then files were read in the
  // content script, where Firefox refuses ("Permission denied to access ...").
  const IS_FIREFOX = (() => { try { return /^moz-extension:/.test(chrome.runtime.getURL("")); } catch (e) { return false; } })() ||
    (typeof content !== "undefined" && !!content && typeof content.fetch === "function");
  // Any browser: if reading here is refused by a security wrapper, read in the background.
  const orBackground = (here, kind) => async (b) => {
    try { return await here(b, kind); } catch (e) {
      if (/permission denied|xray|dead object/i.test((e && e.message) || "")) return backgroundRead(b, kind);
      throw e;
    }
  };
  // pdf.js can't run inside a Firefox content script (its streams cross
  // Firefox's security wrappers and fail with "Permission denied"), so there
  // the background page reads the PDF. Firefox passes the bytes as-is.
  // The bytes come from the page (content.fetch); if Firefox won't view them
  // directly, copy them into this script's own memory first.
  function ownBytes(buf) {
    try { return new Uint8Array(buf).slice(); } catch (e) {
      const view = new Uint8Array(buf.byteLength);
      // Some Firefox builds give content scripts no "content" object.
      const Page = typeof content !== "undefined" && content && content.Uint8Array;
      const src = new (Page || Uint8Array)(buf);
      try { view.set(src); } catch (e2) { for (let i = 0; i < view.length; i++) view[i] = src[i]; }
      return view;
    }
  }
  async function backgroundRead(bytes, kind) {
    const r = await chrome.runtime.sendMessage({ action: "fileExtract", kind, bytes: ownBytes(bytes) });
    if (!r || r.error) throw new Error((r && r.error) || "no reply from the file reader");
    return r;
  }
  const fileKind = (url, type) => (globalThis.HTFiles ? HTFiles.kind(url, type) : (/\.pdf(\?|#|$)/i.test(url) || /application\/pdf/i.test(type || "") ? "pdf" : ""));
  // A video or audio file uploaded to Moodle: the helper transcribes it, so it
  // is listed as a video and its bytes are not read here.
  const isMedia = (url, type) => /\.(mp4|m4v|mov|webm|mkv|avi|mp3|m4a|wav|ogg|oga|aac|flac)(\?|#|$)/i.test(url) || /^(video|audio)\//i.test(type || "");
  const MAX_ATTACHMENTS = 10; // per page
  // Lecture slides full of pictures are often 20 to 60 MB; text is all we keep.
  const MAX_FILE_MB = 200;

  // Pages with hardly any words are usually diagrams: say which, so the AI asks.
  const pictureNote = (pages) => (pages && pages.length
    ? "; almost no text on page" + (pages.length > 1 ? "s " : " ") + pages.join(", ") + ", probably pictures you cannot see" : "");
  // Pages whose Arabic font map is broken extract as garbled symbols: flag for OCR.
  const garbledNote = (pages) => (pages && pages.length
    ? "; garbled text on page" + (pages.length > 1 ? "s " : " ") + pages.join(", ") + ", needs OCR" : "");

  // File bytes -> bundle text ("PDF text (…)" or "File text (…)").
  async function readBody(opts, res, kind) {
    const label = kind === "pdf" ? "PDF" : "File";
    if (res.tooBig) return "> " + label + " larger than " + MAX_FILE_MB + " MB, so its text is not here. Ask the student to paste its text or the part they need.";
    const failed = "> " + label + " text could not be extracted; ask the student to paste its text.";
    if (!res.bytes) return failed;
    try {
      if (kind === "pdf") {
        const extract = opts.extractPdf || (IS_FIREFOX ? (b) => backgroundRead(b, "pdf") : (globalThis.HTPdf && orBackground((b) => HTPdf.extractPdf(b), "pdf")));
        const ex = extract ? await extract(res.bytes) : null;
        return ex && ex.markdown ? "PDF text (" + ex.pages + "/" + ex.pageCount + " pages" + (ex.truncated ? ", truncated" : "") + pictureNote(ex.thinPages) + garbledNote(ex.garbledPages) + "):\n\n" + ex.markdown : failed;
      }
      const extract = opts.extractFile || (IS_FIREFOX ? backgroundRead : (globalThis.HTFiles && orBackground((b, k) => HTFiles.extractFile(b, k), kind)));
      const ex = extract ? await extract(res.bytes, kind) : null;
      return ex && ex.markdown ? ex.markdown : failed;
    } catch (e) {
      if (/password/i.test((e && e.message) || "") || (e && e.name === "PasswordException")) {
        return "> " + label + " is password-protected, so its text is not here. Ask the student to paste its text.";
      }
      dbg("file read failed", { kind, message: (e && e.message) || String(e) });
      return "> " + label + " text extraction failed: " + ((e && e.message) || e) + "; ask the student to paste its text.";
    }
  }

  // Briefs, task sheets and slides attached to a page (assignment, folder, lesson).
  // The student's own submissions are never opened. Same pace as pages.
  async function readAttachments(opts, page, wait, seen) {
    const files = [];
    for (const a of page.attachments || []) {
      if (files.length >= MAX_ATTACHMENTS || (opts.shouldStop && opts.shouldStop())) break;
      const url = (a && a.url) || "";
      if (!url.startsWith(BASE + "/pluginfile.php/") || /\/(assignsubmission_\w+|submission_files)\//.test(url)) continue;
      const kind = fileKind(url, "");
      if (!kind || seen.has(url.split("?")[0])) continue;
      seen.add(url.split("?")[0]);
      await sleep(wait);
      let text;
      try {
        const res = await opts.fetchDoc(url);
        text = res.bytes || res.tooBig ? await readBody(opts, res, kind) : "";
      } catch (e) {
        text = "> Could not fetch this file: " + ((e && e.message) || e);
      }
      let name = url.split("?")[0].split("/").pop();
      try { name = decodeURIComponent(name); } catch (e) { /* keep raw */ }
      if (text) files.push({ name, url, text });
    }
    if (files.length) page.files = files;
    return page;
  }
  const pageFetch = (...args) => (typeof content !== "undefined" && content && typeof content.fetch === "function")
    ? content.fetch(...args) : fetch(...args);

  function parseDoc(html) { return new DOMParser().parseFromString(html, "text/html"); }
  function abso(url) {
    try { return new URL(url, BASE).href; } catch (e) { return url; }
  }
  function readSesskey(html) {
    const m = /"sesskey":"([^"]+)"/.exec(html || "");
    return m ? m[1] : "";
  }
  function courseIdFrom(url) {
    const m = /[?&]id=(\d+)/.exec(url || "");
    return m ? m[1] : "";
  }

  // Google Docs/Slides/Sheets linked from a page: the background reads their text with the
  // student's own Google sign-in, only if they allowed Drive in the popup.
  const GDOC = /https:\/\/docs\.google\.com\/(?:document|presentation|spreadsheets)\/d\/[\w-]{10,}/i;
  async function readGoogleDocs(html, page) {
    if (!html || typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) return;
    const seen = new Set();
    const links = [];
    parseDoc(html).querySelectorAll("a[href]").forEach((a) => {
      const m = GDOC.exec(a.getAttribute("href") || "");
      if (m && !seen.has(m[0]) && links.length < 5) { seen.add(m[0]); links.push({ url: m[0], name: (a.textContent || "").replace(/\s+/g, " ").trim() || "Google document" }); }
    });
    for (const l of links) {
      let r = null;
      try { r = await chrome.runtime.sendMessage({ action: "gdocRead", url: l.url }); } catch (e) { r = null; }
      const head = "\n\n#### Google " + (r && r.kind === "presentation" ? "Slides" : r && r.kind === "spreadsheets" ? "Sheet" : "Doc") + ": " + l.name + "\n\n";
      if (r && r.ok && r.text) page.markdown = String(page.markdown || "") + head + r.text + (r.truncated ? "\n\n_(cut: the rest is not included)_" : "");
      else page.markdown = String(page.markdown || "") + head + "> Not read" + (r && r.needPermission ? " (the student can press 'Allow Google Drive' in the CourseLens popup and read the course again)" : r && r.error ? " (" + r.error + ")" : "") + ". Ask the student to paste its text.";
    }
  }

  // A forum's discussions: read-only, a few, one at a time (same delay as everything else).
  const MAX_DISCUSSIONS = 10;
  async function readForum(opts, html, forumUrl, page, wait) {
    const seen = new Set();
    const urls = [];
    parseDoc(html).querySelectorAll('a[href*="/mod/forum/discuss.php"]').forEach((a) => {
      const u = abso(a.getAttribute("href")).split("#")[0];
      const m = /[?&]d=(\d+)/.exec(u);
      if (m && !seen.has(m[1]) && urls.length < MAX_DISCUSSIONS) { seen.add(m[1]); urls.push({ url: u, name: (a.textContent || "").replace(/\s+/g, " ").trim() }); }
    });
    // Keep only the forum intro/prompt; drop the raw discussion index table
    // (classmates' names, avatars, subscribe links) before appending real posts.
    page.markdown = String(page.markdown || "").replace(/^\|\s*Status\s*\|\s*Discussion\s*\|[^\n]*(?:Started by|Last post|Subscribe)[^\n]*\n(?:\|[^\n]*\n?)*/gmi, "").replace(/\n{3,}/g, "\n\n").trim();
    for (const d of urls) {
      if (opts.shouldStop && opts.shouldStop()) break;
      await sleep(wait);
      try {
        const r = await opts.fetchDoc(d.url);
        if (!r.html) continue;
        const sub = opts.extractFrom(parseDoc(r.html), opts.cfg, d.url, opts.htmlToMd, { baseUrl: r.url || d.url });
        const text = String(sub.markdown || "").trim();
        if (text) page.markdown = String(page.markdown || "") + "\n\n#### Discussion: " + (d.name || sub.title || "") + "\n\n" + text;
      } catch (e) { /* a discussion that fails is simply left out */ }
    }
  }

  async function crawlCourse(opts) {
    const {
      cfg, htmlToMd, courseId, fetchDoc, postJson,
      onPage, onProgress, shouldStop, delay, skip,
      extractFrom,
    } = opts;
    const crawlCfg = cfg.crawl || {};
    const modules = crawlCfg.modules || ["page", "url", "resource"];
    const homeUrl = BASE + "/course/view.php?id=" + courseId;

    const home = await fetchDoc(homeUrl);
    if (!home.html) {
      throw new Error("Session expired while loading the course page (HTTP " + (home.status || "?") +
        ", no HTML — sign in again at your eLearning site)");
    }
    const sesskey = readSesskey(home.html);

    // First choice: Moodle's own course index. If that is missing or refused
    // (older Moodle, another version, blocked), read the activity links off the
    // course page itself, the way a person would.
    let targets = [];
    let skipped = [];
    // A recording or lecture video can sit in any plugin (Zoom, BigBlueButton, H5P, LTI...):
    // judge it by its name too, so "Stroke Record" is not lost to an unknown type.
    const RECORDING_NAME = /record|video|lecture|session|تسجيل|مسجل|فيديو|محاضرة/i;
    const wanted = (cm) => modules.includes(cm.module) || (cm.module !== "label" && RECORDING_NAME.test(cm.name || ""));
    let indexError = sesskey ? null : new Error("sesskey not found on the course page — the session expired; sign in and reopen the course");
    if (sesskey) {
      try {
        const cms = await postJson(cfg, courseId, sesskey);
        const state = Array.isArray(cms) ? cms : (cms && cms.cm) || [];
        // An answer shaped differently from what we know counts as "no index": read the links instead.
        if (!Array.isArray(cms) && !(cms && Array.isArray(cms.cm))) indexError = new Error("The course index came back in an unknown shape");
        targets = state
          .filter((cm) => cm && cm.url && wanted(cm))
          .map((cm) => ({ ...cm, url: abso(cm.url) }));
        skipped = state.filter((cm) => cm && cm.url && cm.name && !wanted(cm));
      } catch (e) { indexError = e; }
    }
    if (!targets.length && indexError) {
      const found = (CourseLens.activityLinks ? CourseLens.activityLinks(parseDoc(home.html), homeUrl, modules) : []);
      if (found.length) targets = found;
      else throw indexError;
    }

    const skipSet = new Set(skip || []);
    const total = 1 + targets.length;
    let done = 0;
    const progress = (title) => onProgress(done, total, title || "");

    const wait = delay == null ? (crawlCfg.delay_ms || 1500) : delay;
    const seenFiles = new Set();
    const homePage = extractFrom(parseDoc(home.html), cfg, homeUrl, htmlToMd);
    if (skipped.length) {
      homePage.markdown = String(homePage.markdown || "").trim() + "\n\n## Activities not read (type not supported)\n" +
        skipped.slice(0, 40).map((cm) => "- " + cm.name + " (" + cm.module + ")").join("\n");
    }
    if (!skipSet.has(homeUrl)) await onPage(await readAttachments(opts, homePage, wait, seenFiles));
    done++; progress(homePage.title);

    for (const cm of targets) {
      if (shouldStop && shouldStop()) return { cancelled: true, done, total };
      const url = cm.url;
      if (skipSet.has(url)) { done++; progress(cm.name); continue; }
      await sleep(wait);
      let page;
      try {
        // One quiet second try for a dropped connection before giving the page up.
        let res;
        const began = Date.now();
        try { res = await fetchDoc(noRedirect(url)); }
        catch (first) {
          if (isLink(url) || !/^Cannot reach/.test((first && first.message) || "")) throw first;
          await sleep(wait * 3);
          res = await fetchDoc(noRedirect(url));
        }
        dbg("fetched", { module: cm.module, url, status: res.status, type: res.contentType, ms: Date.now() - began, size: res.bytes ? res.bytes.byteLength : (res.html || "").length });
        if (/text\/html/i.test(res.contentType || "") && res.html) {
          page = extractFrom(parseDoc(res.html), cfg, url, htmlToMd, { baseUrl: res.url || url });
          if (!page.title && cm.name) page.title = cm.name;
          await readAttachments(opts, page, wait, seenFiles);
          if (cm.module === "forum") await readForum(opts, res.html, url, page, wait);
          await readGoogleDocs(res.html, page);
        } else {
          const kind = fileKind(res.url || url, res.contentType) || (res.bytes || res.tooBig ? "pdf" : "");
          seenFiles.add((res.url || url).split("?")[0]);
          page = {
            type: "resource",
            title: cm.name || url.split("/").pop(),
            course: homePage.course || "",
            section: "",
            source_url: res.url || url,
            activity_url: url,
            captured_at: new Date().toISOString(),
            markdown: kind && (res.bytes || res.tooBig) ? await readBody(opts, res, kind) : "",
            videos: isMedia(res.url || url, res.contentType) ? [{ tag: "video", url: res.url || url }] : [],
            attachments: [{ name: cm.name || "file", url: res.url || url }],
            deadlines: [],
          };
        }
      } catch (e) {
        // Signed out partway: every page after this would be empty. Stop, keep what was read.
        if (/^Session expired/.test((e && e.message) || "")) throw e;
        dbg("activity failed", { module: cm.module, url, message: (e && e.message) || String(e) });
        page = {
          type: "other",
          title: cm.name || url,
          course: homePage.course || "",
          section: "",
          source_url: url,
          captured_at: new Date().toISOString(),
          markdown: isLink(url)
            ? "> This is a link to another website (often a video or tutorial). CourseLens could not read it, so its content is not in this file."
            : "> Could not fetch this page: " + (e && e.message ? e.message : e) + "\n> Its content is not in this file; ask the student to paste it.",
          videos: [], attachments: [], deadlines: [],
        };
      }
      await onPage(page);
      dbg("activity saved", { module: cm.module, textChars: (page.markdown || "").length, files: (page.files || []).length });
      done++; progress(page.title);
    }
    // Stop pressed during the last one still counts as stopped.
    return { cancelled: !!(shouldStop && shouldStop()), done, total };
  }

  // Browser adapters -------------------------------------------------------
  async function defaultFetchDoc(url) {
    let res;
    try {
      res = await pageFetch(url, { credentials: "same-origin" });
    } catch (e) {
      throw new Error("Cannot reach your eLearning site — " + ((e && e.message) || e));
    }
    if (res.redirected && /\/login\//.test(res.url)) throw new Error("Session expired while fetching " + url);
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok) throw new Error("HTTP " + res.status + " loading " + url);
    const isPdf = /application\/pdf/i.test(contentType) || /\.pdf(\?|#|$)/i.test(url);
    const readable = isPdf || (!/text\/html/i.test(contentType) && !!fileKind(res.url || url, contentType));
    if (readable) {
      const len = Number(res.headers.get("content-length") || 0);
      if (len && len > MAX_FILE_MB * 1024 * 1024) return { contentType, url: res.url, status: res.status, tooBig: true };
      const bytes = await res.arrayBuffer();
      return { contentType, url: res.url, bytes, status: res.status };
    }
    if (!/text\/html/i.test(contentType)) return { contentType, url: res.url, html: "", status: res.status };
    return { contentType, url: res.url, html: await res.text(), status: res.status };
  }

  async function defaultPostJson(cfg, courseId, sesskey) {
    const method = (cfg.moodle && cfg.moodle.course_state_method) || "core_courseformat_get_state";
    const path = (cfg.moodle && cfg.moodle.ajax_path) || "/lib/ajax/service.php";
    const res = await pageFetch(BASE + path + "?sesskey=" + encodeURIComponent(sesskey) + "&info=" + method, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([{ index: 0, methodname: method, args: { courseid: Number(courseId) } }]),
    });
    if (!res.ok) throw new Error("HTTP " + res.status + " listing the course activities (session expired?)");
    const json = await res.json();
    const first = Array.isArray(json) ? json[0] : null;
    if (first && first.error) throw new Error("Course index request failed: " + (first.exception && first.exception.message ? first.exception.message : "unknown Moodle error") + " — sign in again and reopen the course");
    const data = first ? first.data : null;
    return typeof data === "string" ? JSON.parse(data) : data;
  }

  let crawling = false;
  let cancelled = false;
  // Progress is best-effort, but reset/page writes must be acknowledged: a
  // storage failure should stop the crawl instead of silently losing pages.
  async function send(msg) {
    const response = await chrome.runtime.sendMessage(msg);
    if (response && response.error) throw new Error(response.error);
    return response;
  }
  const notify = (msg) => send(msg).catch(() => null);
  const reply = (sendResponse, msg) => { try { sendResponse(msg); } catch (e) { /* popup closed */ } };

  async function resolveCourseId(cfg) {
    return courseIdFrom(location.href) || CourseLens.courseIdFromDoc(document, cfg) || "";
  }

  // The progress card is shared with Teams (lib/pagebar.js).
  const showBar = (percent, title, detail, rows) => HTPageBar.show(percent, title, detail, rows);
  const endBar = (percent, title, detail, rows) => HTPageBar.end(percent, title, detail, rows);
  // Stop takes effect after the current page or file, so the button says so.
  const stopButton = () => HTPageBar.button(cancelled ? "Stopping\u2026" : "Stop", stopReading);
  const stopReading = () => { cancelled = true; stopButton(); };
  // After Stop the card stays, with a way back in.
  const offerContinue = (courseId) => HTPageBar.offer("Capture stopped", "What was read is saved. Press Continue for the rest.", "Continue",
    () => { pressStart(courseId).catch((e) => dbg("start failed", e)); });

  // The background transcribes videos while this tab reads: the card shows its
  // bars too, and stays until that work is finished.
  let watched = null; // { courseId, crawl, after: true once reading has ended }
  const videoRows = (crawl) => (globalThis.HTProgress ? HTProgress.bars(crawl).slice(1) : []);
  let ticker = null; // looks again while a step is quiet, to say it is slow
  function stopWatching() {
    clearInterval(ticker);
    ticker = null;
    watched = null;
  }
  function afterReading() {
    const c = watched.crawl;
    if (c && c.status === "transcribing") {
      const slow = globalThis.HTProgress ? HTProgress.slowNote(c) : "";
      showBar(100, "Pages read. Now the videos", slow || "Keep the browser open. CourseLens says here when it is all done.", videoRows(c));
      HTPageBar.button("Stop", () => { stopVideos(watched && watched.courseId).catch((e) => dbg("stop failed", e)); });
      if (!ticker) ticker = setInterval(() => { if (watched && watched.after) afterReading(); }, 5000);
      return;
    }
    const gap = globalThis.HTProgress ? HTProgress.missing(c) : { videos: 0, pictures: 0 };
    if (c && c.transcribeError) {
      endBar(100, "Videos were not read", "Pages are saved. Click the CourseLens icon to set up the video reader.", videoRows(c));
    } else if (gap.videos || gap.pictures) {
      endBar(100, "Done, with gaps", HTProgress.gotText(c) + ". Click the CourseLens icon to try the rest.", videoRows(c));
    } else {
      endBar(100, "Course ready", "Click the CourseLens icon to copy it.", videoRows(c));
    }
    stopWatching();
  }
  // Late progress writes must not bring the old card back while Stop is on its way.
  let stopping = false;
  async function stopVideos(courseId) {
    if (!courseId) return;
    stopping = true;
    stopWatching();
    try { await send({ action: "transcribeCancel", courseId }); }
    finally { stopping = false; }
    HTPageBar.offer("Videos stopped", "What was read is saved. Press Continue for the rest.", "Continue", async () => {
      HTPageBar.dismiss();
      const r = await send({ action: "transcribeStart", courseId, manual: true });
      if (r && r.queued) watchPass(courseId, await chrome.runtime.sendMessage({ action: "crawlGet", courseId }));
    });
  }
  // A pass started from the popup, or still running when the page opened, gets
  // the card too: the student should never have to guess whether it is working.
  function watchPass(courseId, crawl) {
    if (stopping || watched || !crawl || crawl.status !== "transcribing") return;
    watched = { courseId: String(courseId), crawl, after: true };
    afterReading();
  }
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !globalThis.HTProgress) return;
      const here = typeof location !== "undefined" ? courseIdFrom(location.href) : "";
      if (!watched && here) {
        const found = HTProgress.changed(null, changes, here);
        if (found) watchPass(here, found);
        return;
      }
      if (!watched) return;
      const next = HTProgress.changed(watched.crawl, changes, watched.courseId);
      if (!next) return;
      watched.crawl = next;
      if (watched.after) afterReading();
    });
  }

  async function startCrawl(msg) {
    if (crawling) throw new Error("A crawl is already running");
    const cfg = await CourseLens.loadConfig();
    const courseId = msg.courseId || (await resolveCourseId(cfg));
    if (!courseId) throw new Error("Not a course page");

    // Stop pressed while the start was on its way: leave the saved capture alone.
    if (msg.keepStop && cancelled) { offerContinue(courseId); return { cancelled: true }; }
    crawling = true; cancelled = false;
    dbg("crawl start", { contentObject: typeof content, pageFetch: typeof content !== "undefined" && !!content && typeof content.fetch === "function" });
    const startedAt = Date.now();
    let percent = 0;
    let detail = "";
    watched = { courseId: String(courseId), crawl: null, after: false };
    showBar(0, "CourseLens is reading", "Listing the course");
    stopButton();
    try {
      // Await the reset so no page write can land before it.
      await send({ action: "crawlReset", courseId, resume: !!msg.resume, courseTitle: msg.courseTitle || "" });
      const result = await crawlCourse({
        cfg, htmlToMd: globalThis.htmlToMd, courseId,
        fetchDoc: defaultFetchDoc, postJson: defaultPostJson,
        extractFrom: CourseLens.extractFrom,
        skip: msg.skip || [],
        shouldStop: () => cancelled,
        onPage: (page) => send({ action: "crawlPage", courseId, page }),
        onProgress: (done, total, current) => {
          percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
          const eta = globalThis.HTProgress ? ", " + HTProgress.label(HTProgress.secondsLeft(startedAt, done, total)) : "";
          detail = "Page " + done + " of " + total + eta;
          showBar(percent, "CourseLens is reading", detail, videoRows(watched && watched.crawl));
          stopButton();
          return notify({ action: "crawlProgress", courseId, done, total, current });
        },
      });
      const saved = await send({ action: result.cancelled ? "crawlCancel" : "crawlDone", courseId });
      if (result.cancelled) { watched = null; offerContinue(courseId); }
      else if (watched) {
        watched.after = true;
        watched.crawl = (saved && saved.status && saved) || watched.crawl;
        afterReading();
      }
      return result;
    } catch (e) {
      watched = null;
      dbg("crawl failed", e);
      endBar(percent, "Capture stopped", "Open CourseLens to see why.");
      await notify({ action: "crawlError", courseId, error: e && e.message ? e.message : String(e) });
      throw e;
    } finally {
      crawling = false;
    }
  }

  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (!msg) return;
    if (msg.action === "crawlCancel") {
      cancelled = true;
      // No crawl running in this tab means the stored state is stale (tab was
      // reloaded or closed); clear it so the course is not stuck "running".
      if (!crawling) notify({ action: "crawlCancel", courseId: msg.courseId || courseIdFrom(location.href) || "" });
      send({ ok: true });
      return;
    }
    if (msg.action !== "crawlStart") return;
    startCrawl(msg)
      .then((result) => reply(send, { ok: true, ...result }))
      .catch((e) => reply(send, { ok: false, error: e && e.message ? e.message : String(e) }));
    return true;
  });

  // --- Automation ---------------------------------------------------------
  // Fill the student profile from the course the student opened: course codes
  // feed pack lookup, language comes from the page.
  async function syncProfile(cfg) {
    const type = CourseLens.detectType(cfg, location.href);
    if (type === "other") return null;
    const info = CourseLens.courseInfo(document, cfg, type);
    if (!info.courseCode) return null;

    const { profile = {} } = await chrome.storage.sync.get("profile");
    const codes = String(profile.courses || "").split(",").map((s) => s.trim()).filter(Boolean);
    const names = Object.assign({}, profile.courseNames || {});
    let changed = false;
    if (!codes.includes(info.courseCode)) { codes.push(info.courseCode); changed = true; }
    if (info.courseName && names[info.courseCode] !== info.courseName) { names[info.courseCode] = info.courseName; changed = true; }
    // The page's lang attribute is a code ("en"); the profile uses names.
    const named = (l) => (/^ar\b/i.test(l || "") ? "Arabic" : /^en\b/i.test(l || "") ? "English" : l || "");
    const language = named(profile.language) || named(info.language) || "English";
    if (language !== profile.language) changed = true;

    if (!changed) return profile;
    const next = Object.assign({}, profile, { courses: codes.join(", "), courseNames: names, language });
    await chrome.storage.sync.set({ profile: next });
    return next;
  }

  // Marked "running" but silent for minutes: the tab was closed or reloaded.
  // The rule itself lives in lib/auto-rule.js (shared with the Teams capture).
  const isStale = (status, now) => HTAutoRule.isStale(status, now);
  const shouldAutoStart = (status, auto, now, version) =>
    HTAutoRule.shouldAutoStart(status, !!(auto && auto.crawl_on_course_open), auto && auto.skip_if_fresh_hours, now, version);

  // The newest "updatedAt" may be in the course's progress record.
  const withProgress = (all, k) => (globalThis.HTProgress ? HTProgress.merge(all[k], all[HTProgress.keyFor(k.slice(6))]) : all[k]);

  // Another tab is reading a course right now: wait, so eLearning never gets two
  // crawls at once from this computer.
  async function otherCourseReading(courseId) {
    const all = (await chrome.storage.local.get(null)) || {};
    return Object.keys(all).some((k) => k.startsWith("crawl:") && k !== "crawl:" + courseId &&
      all[k] && all[k].status === "running" && !isStale(withProgress(all, k), Date.now()));
  }

  async function autoStart() {
    const cfg = await CourseLens.loadConfig();
    const auto = cfg.auto || {};
    if (!auto.crawl_on_course_open) return null;
    if (document.visibilityState === "hidden") {
      dbg("waiting for the tab to be shown");
      return new Promise((resolve) => {
        const shown = () => {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", shown);
          resolve(autoStart());
        };
        document.addEventListener("visibilitychange", shown);
      });
    }
    // Only a course home page starts the course crawl and fills the profile.
    if (CourseLens.detectType(cfg, location.href) !== "course_home") return null;
    await syncProfile(cfg);
    const courseId = await resolveCourseId(cfg);
    if (!courseId) return null;
    const status = await chrome.runtime.sendMessage({ action: "crawlGet", courseId }).catch(() => null);
    const version = chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "";
    const offer = shouldAutoStart(status, auto, Date.now(), version);
    dbg("offer to read", { offer, course: courseId, status: status && status.status, lastUpdate: status && status.updatedAt });
    if (status && status.status === "cancelled") { offerContinue(courseId); return null; }
    if (!offer) { watchPass(courseId, status); return null; }
    const again = !!status && status.status === "done";
    const partial = partlyRead(status);
    HTPageBar.offer("CourseLens",
      again ? "Read this course again to get what is new." : partial ? "Part of this course is saved." : "Ready to read this course.",
      partial ? "Continue" : "Start",
      () => { pressStart(courseId).catch((e) => dbg("start failed", e)); });
    return null;
  }

  const partlyRead = (status) => !!status && ((status.pages || []).length > 0) &&
    (status.status === "cancelled" || status.status === "error" || isStale(status, Date.now()));

  // The student pressed Start or Continue.
  let starting = false;
  async function pressStart(courseId) {
    if (starting || crawling) return null;
    starting = true;
    cancelled = false;
    try {
      const cfg = await CourseLens.loadConfig();
      while (await otherCourseReading(courseId)) {
        showBar(0, "Waiting", "Another course is being read. This one starts after it.");
        stopButton();
        await sleep((cfg.auto || {}).busy_retry_ms || 5000);
        if (cancelled) { offerContinue(courseId); return null; }
      }
      const status = await chrome.runtime.sendMessage({ action: "crawlGet", courseId }).catch(() => null);
      if (status && status.status === "running" && !isStale(status, Date.now())) { HTPageBar.dismiss(); return null; }
      const resume = partlyRead(status);
      const skip = resume ? status.pages.map((p) => p.source_url).filter(Boolean) : [];
      return await startCrawl({ courseId, resume, skip, keepStop: true, courseTitle: (status && status.courseTitle) || "" });
    } finally {
      starting = false;
    }
  }

  CourseLens.crawlCourse = crawlCourse;
  CourseLens.startCrawl = startCrawl;
  CourseLens.syncProfile = syncProfile;
  CourseLens.shouldAutoStart = shouldAutoStart;
  CourseLens.autoStart = autoStart;
  CourseLens.pressStart = pressStart;

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id) {
    setTimeout(() => { autoStart().catch((e) => dbg("auto read failed", e)); }, 500);
    // What the browser does to the tab while it is being read.
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("visibilitychange", () => { if (crawling) dbg("tab " + document.visibilityState); });
      document.addEventListener("freeze", () => { if (crawling) dbg("tab frozen by the browser"); });
      addEventListener("pagehide", () => { if (crawling) dbg("tab closed or left while reading"); });
    }
  }
})();

