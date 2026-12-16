// Course crawler (runs in the content script of the course page).
// Same-origin fetches use the student's own session; strictly sequential with a delay.
// Pure orchestration is exposed as HTUBridge.crawlCourse for tests.
(function () {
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
      const src = new (content.Uint8Array || Uint8Array)(buf);
      for (let i = 0; i < view.length; i++) view[i] = src[i];
      return view;
    }
  }
  async function backgroundRead(bytes, kind) {
    const r = await chrome.runtime.sendMessage({ action: "fileExtract", kind, bytes: ownBytes(bytes) });
    if (!r || r.error) throw new Error((r && r.error) || "no reply from the file reader");
    return r;
  }
  const fileKind = (url, type) => (globalThis.HTFiles ? HTFiles.kind(url, type) : (/\.pdf(\?|#|$)/i.test(url) || /application\/pdf/i.test(type || "") ? "pdf" : ""));
  const MAX_ATTACHMENTS = 10; // per page

  // Pages with hardly any words are usually diagrams: say which, so the AI asks.
  const pictureNote = (pages) => (pages && pages.length
    ? "; almost no text on page" + (pages.length > 1 ? "s " : " ") + pages.join(", ") + ", probably pictures you cannot see" : "");

  // File bytes -> bundle text ("PDF text (…)" or "File text (…)").
  async function readBody(opts, res, kind) {
    const label = kind === "pdf" ? "PDF" : "File";
    if (res.tooBig) return "> " + label + " larger than 20 MB — open it on eLearning.";
    const failed = "> " + label + " text could not be extracted; open it on eLearning.";
    if (!res.bytes) return failed;
    try {
      if (kind === "pdf") {
        const extract = opts.extractPdf || (IS_FIREFOX ? (b) => backgroundRead(b, "pdf") : (globalThis.HTPdf && orBackground((b) => HTPdf.extractPdf(b), "pdf")));
        const ex = extract ? await extract(res.bytes) : null;
        return ex && ex.markdown ? "PDF text (" + ex.pages + "/" + ex.pageCount + " pages" + (ex.truncated ? ", truncated" : "") + pictureNote(ex.thinPages) + "):\n\n" + ex.markdown : failed;
      }
      const extract = opts.extractFile || (IS_FIREFOX ? backgroundRead : (globalThis.HTFiles && orBackground((b, k) => HTFiles.extractFile(b, k), kind)));
      const ex = extract ? await extract(res.bytes, kind) : null;
      return ex && ex.markdown ? ex.markdown : failed;
    } catch (e) {
      return "> " + label + " text extraction failed: " + ((e && e.message) || e) + " — open it on eLearning.";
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
        ", no HTML — sign in again at elearning.htu.edu.jo)");
    }
    const sesskey = readSesskey(home.html);
    if (!sesskey) throw new Error("sesskey not found on the course page — the session expired; sign in and reopen the course");

    const cms = await postJson(cfg, courseId, sesskey);
    const state = Array.isArray(cms) ? cms : (cms && cms.cm) || [];
    const targets = state
      .filter((cm) => cm && cm.url && modules.includes(cm.module))
      .map((cm) => ({ ...cm, url: abso(cm.url) }));

    const skipSet = new Set(skip || []);
    const total = 1 + targets.length;
    let done = 0;
    const progress = (title) => onProgress(done, total, title || "");

    const wait = delay == null ? (crawlCfg.delay_ms || 1500) : delay;
    const seenFiles = new Set();
    const homePage = extractFrom(parseDoc(home.html), cfg, homeUrl, htmlToMd);
    if (!skipSet.has(homeUrl)) await onPage(await readAttachments(opts, homePage, wait, seenFiles));
    done++; progress(homePage.title);

    for (const cm of targets) {
      if (shouldStop && shouldStop()) return { cancelled: true, done, total };
      const url = cm.url;
      if (skipSet.has(url)) { done++; progress(cm.name); continue; }
      await sleep(wait);
      let page;
      try {
        const res = await fetchDoc(noRedirect(url));
        if (/text\/html/i.test(res.contentType || "") && res.html) {
          page = extractFrom(parseDoc(res.html), cfg, url, htmlToMd, { baseUrl: res.url || url });
          if (!page.title && cm.name) page.title = cm.name;
          await readAttachments(opts, page, wait, seenFiles);
        } else {
          const kind = fileKind(res.url || url, res.contentType) || (res.bytes || res.tooBig ? "pdf" : "");
          seenFiles.add((res.url || url).split("?")[0]);
          page = {
            type: "resource",
            title: cm.name || url.split("/").pop(),
            course: homePage.course || "",
            section: "",
            source_url: res.url || url,
            captured_at: new Date().toISOString(),
            markdown: kind && (res.bytes || res.tooBig) ? await readBody(opts, res, kind) : "",
            videos: [],
            attachments: [{ name: cm.name || "file", url: res.url || url }],
            deadlines: [],
          };
        }
      } catch (e) {
        page = {
          type: "other",
          title: cm.name || url,
          course: homePage.course || "",
          section: "",
          source_url: url,
          captured_at: new Date().toISOString(),
          markdown: isLink(url)
            ? "> This is a link to another website (often a video or tutorial). HTU Bridge could not read it, so its content is not in this file."
            : "> Could not fetch this page: " + (e && e.message ? e.message : e) + "\n> Its content is not in this file.",
          videos: [], attachments: [], deadlines: [],
        };
      }
      await onPage(page);
      done++; progress(page.title);
    }
    return { cancelled: false, done, total };
  }

  // Browser adapters -------------------------------------------------------
  async function defaultFetchDoc(url) {
    let res;
    try {
      res = await pageFetch(url, { credentials: "same-origin" });
    } catch (e) {
      throw new Error("Cannot reach elearning.htu.edu.jo — " + ((e && e.message) || e));
    }
    if (res.redirected && /\/login\//.test(res.url)) throw new Error("Session expired while fetching " + url);
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok) throw new Error("HTTP " + res.status + " loading " + url);
    const isPdf = /application\/pdf/i.test(contentType) || /\.pdf(\?|#|$)/i.test(url);
    const readable = isPdf || (!/text\/html/i.test(contentType) && !!fileKind(res.url || url, contentType));
    if (readable) {
      const len = Number(res.headers.get("content-length") || 0);
      if (len && len > 20 * 1024 * 1024) return { contentType, url: res.url, status: res.status, tooBig: true };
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
    return courseIdFrom(location.href) || HTUBridge.courseIdFromDoc(document, cfg) || "";
  }

  // The progress card is shared with Teams (lib/pagebar.js).
  const showBar = (percent, title, detail, rows) => HTPageBar.show(percent, title, detail, rows);
  const endBar = (percent, title, detail, rows) => HTPageBar.end(percent, title, detail, rows);

  // The background transcribes videos while this tab reads: the card shows its
  // bars too, and stays until that work is finished.
  let watched = null; // { courseId, crawl, after: true once reading has ended }
  const videoRows = (crawl) => (globalThis.HTProgress ? HTProgress.bars(crawl).slice(1) : []);
  function afterReading() {
    const c = watched.crawl;
    if (c && c.status === "transcribing") {
      showBar(100, "Pages read", "Copy opens when videos and pictures finish.", videoRows(c));
    } else {
      endBar(100, "Course ready", "Click the HTU Bridge icon to copy it.", videoRows(c));
      watched = null;
    }
  }
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      const change = watched && area === "local" && changes["crawl:" + watched.courseId];
      if (!change || !change.newValue) return;
      watched.crawl = change.newValue;
      if (watched.after) afterReading();
    });
  }

  async function startCrawl(msg) {
    if (crawling) throw new Error("A crawl is already running");
    const cfg = await HTUBridge.loadConfig();
    const courseId = msg.courseId || (await resolveCourseId(cfg));
    if (!courseId) throw new Error("Not a course page");

    crawling = true; cancelled = false;
    const startedAt = Date.now();
    let percent = 0;
    let detail = "";
    watched = { courseId: String(courseId), crawl: null, after: false };
    try {
      // Await the reset so no page write can land before it.
      await send({ action: "crawlReset", courseId, resume: !!msg.resume, courseTitle: msg.courseTitle || "" });
      const result = await crawlCourse({
        cfg, htmlToMd: globalThis.htmlToMd, courseId,
        fetchDoc: defaultFetchDoc, postJson: defaultPostJson,
        extractFrom: HTUBridge.extractFrom,
        skip: msg.skip || [],
        shouldStop: () => cancelled,
        onPage: (page) => send({ action: "crawlPage", courseId, page }),
        onProgress: (done, total, current) => {
          percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
          const eta = globalThis.HTProgress ? ", " + HTProgress.label(HTProgress.secondsLeft(startedAt, done, total)) : "";
          detail = "Page " + done + " of " + total + eta;
          showBar(percent, "HTU Bridge is reading", detail, videoRows(watched && watched.crawl));
          return notify({ action: "crawlProgress", courseId, done, total, current });
        },
      });
      const saved = await send({ action: result.cancelled ? "crawlCancel" : "crawlDone", courseId });
      if (result.cancelled) { watched = null; endBar(percent, "Capture stopped", "Open HTU Bridge to continue."); }
      else if (watched) {
        watched.after = true;
        watched.crawl = (saved && saved.status && saved) || watched.crawl;
        afterReading();
      }
      return result;
    } catch (e) {
      watched = null;
      endBar(percent, "Capture stopped", "Open HTU Bridge to see why.");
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
    const type = HTUBridge.detectType(cfg, location.href);
    if (type === "other") return null;
    const info = HTUBridge.courseInfo(document, cfg, type);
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

  async function autoStart() {
    const cfg = await HTUBridge.loadConfig();
    const auto = cfg.auto || {};
    if (!auto.crawl_on_course_open) return null;
    if (document.visibilityState === "hidden") return null;
    // Only a course home page starts the course crawl and fills the profile.
    if (HTUBridge.detectType(cfg, location.href) !== "course_home") return null;
    await syncProfile(cfg);
    const courseId = await resolveCourseId(cfg);
    if (!courseId) return null;
    const status = await chrome.runtime.sendMessage({ action: "crawlGet", courseId }).catch(() => null);
    const version = chrome.runtime.getManifest ? chrome.runtime.getManifest().version : "";
    if (!shouldAutoStart(status, auto, Date.now(), version)) return null;
    const resume = isStale(status, Date.now());
    const skip = resume ? (status.pages || []).map((p) => p.source_url).filter(Boolean) : [];
    return startCrawl({ courseId, resume, skip, courseTitle: (status && status.courseTitle) || "" });
  }

  HTUBridge.crawlCourse = crawlCourse;
  HTUBridge.startCrawl = startCrawl;
  HTUBridge.syncProfile = syncProfile;
  HTUBridge.shouldAutoStart = shouldAutoStart;
  HTUBridge.autoStart = autoStart;

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id) {
    setTimeout(() => { autoStart().catch(() => {}); }, 500);
  }
})();

