// Course crawler (runs in the content script of the course page).
// Same-origin fetches use the student's own session; strictly sequential with a delay.
// Pure orchestration is exposed as HTUBridge.crawlCourse for tests.
(function () {
  const BASE = (location.origin && /https?:/.test(location.origin)) ? location.origin : "https://elearning.htu.edu.jo";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Firefox runs content-script fetch() as the extension; content.fetch() runs
  // it as the page, so the student's own session applies exactly as in Chrome.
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

    const homePage = extractFrom(parseDoc(home.html), cfg, homeUrl, htmlToMd);
    if (!skipSet.has(homeUrl)) await onPage(homePage);
    done++; progress(homePage.title);

    for (const cm of targets) {
      if (shouldStop && shouldStop()) return { cancelled: true, done, total };
      const url = cm.url;
      if (skipSet.has(url)) { done++; progress(cm.name); continue; }
      await sleep(delay == null ? (crawlCfg.delay_ms || 1500) : delay);
      let page;
      try {
        const res = await fetchDoc(url);
        if (/text\/html/i.test(res.contentType || "") && res.html) {
          page = extractFrom(parseDoc(res.html), cfg, url, htmlToMd, { baseUrl: res.url || url });
        } else if (res.bytes || res.tooBig) {
          let body = res.tooBig
            ? "> PDF larger than 20 MB — open the link instead."
            : "> PDF text could not be extracted; open the link.";
          if (res.bytes) {
            try {
              const extract = opts.extractPdf || (globalThis.HTPdf && HTPdf.extractPdf);
              const ex = extract ? await extract(res.bytes) : null;
              if (ex && ex.markdown) {
                body = "PDF text (" + ex.pages + "/" + ex.pageCount + " pages" + (ex.truncated ? ", truncated" : "") + "):\n\n" + ex.markdown;
              }
            } catch (e) {
              body = "> PDF text extraction failed: " + ((e && e.message) || e) + " — open the link instead.";
            }
          }
          page = {
            type: "resource",
            title: cm.name || url.split("/").pop(),
            course: homePage.course || "",
            section: "",
            source_url: res.url || url,
            captured_at: new Date().toISOString(),
            markdown: body,
            videos: [],
            attachments: [{ name: cm.name || "file", url: res.url || url }],
            deadlines: [],
          };
        } else {
          page = {
            type: "resource",
            title: cm.name || url.split("/").pop(),
            course: homePage.course || "",
            section: "",
            source_url: res.url || url,
            captured_at: new Date().toISOString(),
            markdown: "",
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
          markdown: "> Could not fetch this page: " + (e && e.message ? e.message : e) + "\n> Open the link in the browser to check access or availability.",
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
    if (isPdf) {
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

  async function startCrawl(msg) {
    if (crawling) throw new Error("A crawl is already running");
    const cfg = await HTUBridge.loadConfig();
    const courseId = msg.courseId || (await resolveCourseId(cfg));
    if (!courseId) throw new Error("Not a course page");

    crawling = true; cancelled = false;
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
        onProgress: (done, total, current) => notify({ action: "crawlProgress", courseId, done, total, current }),
      });
      await send({ action: result.cancelled ? "crawlCancel" : "crawlDone", courseId });
      return result;
    } catch (e) {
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
    const language = profile.language || info.language || "English";
    if (language !== profile.language) changed = true;

    if (!changed) return profile;
    const next = Object.assign({}, profile, { courses: codes.join(", "), courseNames: names, language });
    await chrome.storage.sync.set({ profile: next });
    return next;
  }

  // Never auto-resume a crawl the student cancelled, and do not re-crawl a
  // course that was captured recently.
  function shouldAutoStart(status, auto, now) {
    if (!auto || !auto.crawl_on_course_open) return false;
    if (!status) return true;
    if (status.status !== "done") return false;
    const hours = Number(auto.skip_if_fresh_hours || 0);
    if (!(hours > 0)) return true;
    const last = Date.parse(status.updatedAt || "") || 0;
    return !last || now - last > hours * 3600 * 1000;
  }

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
    if (!shouldAutoStart(status, auto, Date.now())) return null;
    return startCrawl({ courseId, resume: false, skip: [], courseTitle: (status && status.courseTitle) || "" });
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

