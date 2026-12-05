// Course crawler (runs in the content script of the course page).
// Same-origin fetches use the student's own session; strictly sequential with a delay.
// Pure orchestration is exposed as HTUBridge.crawlCourse for tests.
(function () {
  const BASE = "https://elearning.htu.edu.jo";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    if (!home.html) throw new Error("Course page returned no HTML (session expired?)");
    const sesskey = readSesskey(home.html);
    if (!sesskey) throw new Error("sesskey not found on the course page (session expired?)");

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
          markdown: "> Could not fetch this page: " + (e && e.message ? e.message : e),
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
    const res = await fetch(url, { credentials: "same-origin" });
    if (res.redirected && /\/login\//.test(res.url)) throw new Error("Session expired");
    const contentType = res.headers.get("content-type") || "";
    if (!/text\/html/i.test(contentType)) return { contentType, url: res.url, html: "" };
    return { contentType, url: res.url, html: await res.text() };
  }

  async function defaultPostJson(cfg, courseId, sesskey) {
    const method = (cfg.moodle && cfg.moodle.course_state_method) || "core_courseformat_get_state";
    const path = (cfg.moodle && cfg.moodle.ajax_path) || "/lib/ajax/service.php";
    const res = await fetch(BASE + path + "?sesskey=" + encodeURIComponent(sesskey) + "&info=" + method, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([{ index: 0, methodname: method, args: { courseid: Number(courseId) } }]),
    });
    if (!res.ok) throw new Error("course state request failed: HTTP " + res.status);
    const json = await res.json();
    const first = Array.isArray(json) ? json[0] : null;
    if (first && first.error) throw new Error("course state error: " + (first.exception && first.exception.message ? first.exception.message : "unknown"));
    const data = first ? first.data : null;
    return typeof data === "string" ? JSON.parse(data) : data;
  }

  let crawling = false;
  let cancelled = false;
  const notify = (msg) => chrome.runtime.sendMessage(msg).catch(() => {});
  const reply = (send, msg) => { try { send(msg); } catch (e) { /* popup closed */ } };

  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (!msg) return;
    if (msg.action === "crawlCancel") { cancelled = true; send({ ok: true }); return; }
    if (msg.action !== "crawlStart") return;
    if (crawling) { reply(send, { ok: false, error: "A crawl is already running" }); return; }
    const courseId = msg.courseId || courseIdFrom(location.href);
    if (!courseId) { reply(send, { ok: false, error: "Not a course page" }); return; }

    crawling = true; cancelled = false;
    (async () => {
      try {
        const cfg = await HTUBridge.loadConfig();
        notify({ action: "crawlReset", courseId, resume: !!msg.resume, courseTitle: msg.courseTitle || "" });
        const result = await crawlCourse({
          cfg, htmlToMd: globalThis.htmlToMd, courseId,
          fetchDoc: defaultFetchDoc, postJson: defaultPostJson,
          extractFrom: HTUBridge.extractFrom,
          skip: msg.skip || [],
          shouldStop: () => cancelled,
          onPage: (page) => notify({ action: "crawlPage", courseId, page }),
          onProgress: (done, total, current) => notify({ action: "crawlProgress", courseId, done, total, current }),
        });
        notify({ action: result.cancelled ? "crawlCancel" : "crawlDone", courseId });
        reply(send, { ok: true, ...result });
      } catch (e) {
        const error = e && e.message ? e.message : String(e);
        notify({ action: "crawlError", courseId, error });
        reply(send, { ok: false, error });
      } finally {
        crawling = false;
      }
    })();
    return true;
  });

  HTUBridge.crawlCourse = crawlCourse;
})();
