// Content script: extracts the current Moodle page as Markdown + metadata.
// Config-driven (config.json). Pure helpers are exposed on globalThis.HTUBridge
// so tests can run them against samples/ in jsdom.
(function () {
  const DEFAULTS = {
    breadcrumb: ".breadcrumb li",
    strip: ["script", "style", "noscript", "nav", "header", "footer"],
    video_pattern: "youtube|youtu\\.be|vimeo|\\.mp4|\\.m3u8|\\.webm|kaltura|panopto|zoom|hvp|h5p|stream|video",
    attachment_pattern: "pluginfile\\.php|\\.(pdf|docx?|pptx?|xlsx?|zip|txt|rtf|csv)($|\\?)",
  };
  let CFG = null;

  async function loadConfig() {
    if (CFG) return CFG;
    try {
      const stored = await chrome.storage.local.get("auto-update:config");
      if (stored["auto-update:config"] && stored["auto-update:config"].config) {
        CFG = stored["auto-update:config"].config;
        return CFG;
      }
    } catch (e) { /* storage unavailable, fall through to bundled */ }
    try { CFG = await (await fetch(chrome.runtime.getURL("config.json"))).json(); }
    catch (e) { CFG = { pages: {}, strip: DEFAULTS.strip }; }
    return CFG;
  }

  function abs(url, base) {
    if (!url) return "";
    try { return new URL(url, base).href; } catch (e) { return url; }
  }

  function detectType(cfg, url) {
    for (const [type, p] of Object.entries(cfg.pages || {})) {
      if ((p.url_patterns || []).some((re) => new RegExp(re).test(url))) return type;
    }
    return "other";
  }

  function pickContent(doc, cfg, type) {
    const sels = ((cfg.pages || {})[type] || {}).content || ["#region-main", "main", "[role=main]"];
    for (const s of sels) { const el = doc.querySelector(s); if (el) return el; }
    return doc.body;
  }

  // Breadcrumb items look like "My courses / ►", "Course name / ►", "Section / ►", "Page".
  function readBreadcrumb(doc, cfg) {
    const sel = cfg.breadcrumb || DEFAULTS.breadcrumb;
    return Array.from(doc.querySelectorAll(sel))
      .map((li) => li.textContent.replace(/\s*\/\s*►\s*$/, "").trim())
      .filter(Boolean);
  }

  function metaFromBreadcrumb(doc, cfg, type) {
    const items = readBreadcrumb(doc, cfg);
    if (!items.length) return {};
    const meta = { course: items[1] || "", title: items[items.length - 1] || "" };
    if (items.length >= 4 && type !== "grades") meta.section = items[items.length - 2];
    return meta;
  }

  function slug(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  // Section/cohort suffixes do not belong in the course-pack lookup key.
  function courseCode(name) {
    return slug(String(name || "").replace(/\s*\([^)]*\)\s*$/, ""));
  }

  // Course metadata for the auto-filled student profile (pack lookup uses courseCode).
  function courseInfo(doc, cfg, type) {
    const name = metaFromBreadcrumb(doc, cfg, type).course || "";
    return {
      courseName: name,
      courseCode: courseCode(name),
      language: (doc.documentElement && doc.documentElement.lang) || "",
    };
  }

  // Course id from the breadcrumb link, so any page inside a course can be crawled.
  function courseIdFromDoc(doc, cfg) {
    const sel = (cfg.breadcrumb || DEFAULTS.breadcrumb) + " a[href*=\"course/view.php\"]";
    const link = doc.querySelector(sel) || doc.querySelector("a[href*=\"/course/view.php?id=\"]");
    if (!link) return "";
    const m = /[?&]id=(\d+)/.exec(link.getAttribute("href") || "");
    return m ? m[1] : "";
  }

  function cleanTitle(raw, type) {
    let t = (raw || "").replace(/\s*\|\s*HTU eLearning\s*$/i, "").replace(/^Course:\s*/i, "").trim();
    if (type === "grades") {
      const parts = t.split("|").map((s) => s.trim());
      return parts.find((p) => /grade/i.test(p)) || parts[0] || t;
    }
    const parts = t.split(" | ").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) t = parts[0];
    const colon = t.split(": ");
    if (colon.length > 1) t = colon[colon.length - 1];
    return t.trim();
  }

  function findVideos(cfg, root, base) {
    const re = new RegExp(cfg.video_pattern || DEFAULTS.video_pattern, "i");
    const seen = new Set(), out = [];
    root.querySelectorAll("iframe, source, video, a").forEach((t) => {
      const src = t.getAttribute("src") || t.getAttribute("href") || "";
      if (!src || !re.test(src)) return;
      const url = abs(src, base);
      if (seen.has(url)) return;
      seen.add(url);
      out.push({ tag: t.tagName.toLowerCase(), url });
    });
    return out;
  }

  function findAttachments(cfg, root, base) {
    const re = new RegExp(cfg.attachment_pattern || DEFAULTS.attachment_pattern, "i");
    const seen = new Set(), out = [];
    root.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href") || "";
      if (!re.test(href)) return;
      const url = abs(href, base);
      if (seen.has(url)) return;
      seen.add(url);
      const name = (a.getAttribute("title") || a.textContent || "").trim() || url.split("/").pop();
      out.push({ name, url });
    });
    return out;
  }

  function findDeadlines(cfg, type, doc) {
    const sels = ((cfg.pages || {})[type] || {}).deadline || [];
    const seen = new Set(), out = [];
    sels.forEach((s) => doc.querySelectorAll(s).forEach((el) => {
      const text = el.textContent.replace(/\s+/g, " ").trim();
      if (text && !seen.has(text)) { seen.add(text); out.push(text); }
    }));
    return out;
  }

  // Moodle escapes data-activityname twice ("Planning &amp; Analysis").
  const decodeEntities = (s) => s.replace(/&(amp|lt|gt|quot|#39|#039);/g, (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#039": "'" })[e]);
  const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp|svg)(\?|#|$)/i;

  // Course home: clean outline of sections -> activities (links), not the noisy course-content HTML.
  function courseOutline(cfg, root, base) {
    const page = (cfg.pages || {}).course_home || {};
    const secSel = page.sections || ".course-section";
    const titleSel = page.section_title || ".course-section-header h4, .sectionname, h4";
    const actSel = page.activities || ".activity-item";
    const linkSel = page.activity_link || ".activityname a, a.aalink, a";
    const out = [];
    root.querySelectorAll(secSel).forEach((sec) => {
      const titleEl = sec.querySelector(titleSel);
      const title = titleEl ? titleEl.textContent.trim() : "";
      const lines = [];
      sec.querySelectorAll(actSel).forEach((act) => {
        let name = decodeEntities((act.getAttribute("data-activityname") || "").trim());
        const link = act.querySelector(linkSel);
        const href = link ? abs(link.getAttribute("href"), base) : "";
        // A label that is just a picture ("Text and media area" -> AI Policy.png):
        // name it after the file and say the AI can't read it.
        if (name && href && IMAGE_RE.test(href)) {
          let file = href.split(/[?#]/)[0].split("/").pop();
          try { file = decodeURIComponent(file); } catch (e) { /* keep raw */ }
          if (/^text and media area$/i.test(name)) name = file.replace(IMAGE_RE, "");
          lines.push(`- [${name}](${href}) _(image: not readable here; ask the student what it says)_`);
          return;
        }
        if (name) lines.push(href ? `- [${name}](${href})` : `- ${name}`);
      });
      if (title || lines.length) out.push(`## ${title || "Section"}`, "", ...lines, "");
    });
    return out.join("\n").trim();
  }

  function extractFrom(doc, cfg, url, htmlToMd, opts) {
    opts = opts || {};
    const type = detectType(cfg, url);
    const base = opts.baseUrl || url;
    const root = pickContent(doc, cfg, type);
    const crumb = metaFromBreadcrumb(doc, cfg, type);
    const videos = findVideos(cfg, root, base);
    const attachments = findAttachments(cfg, root, base);
    const deadlines = findDeadlines(cfg, type, doc);

    let markdown;
    if (type === "course_home") {
      markdown = courseOutline(cfg, root, base);
    } else {
      const clone = root.cloneNode(true);
      (cfg.strip || DEFAULTS.strip).forEach((s) => clone.querySelectorAll(s).forEach((n) => n.remove()));
      markdown = htmlToMd(clone, { baseUrl: base });
      // Video lessons often hold nothing but an iframe; keep an exportable trace of it.
      if (!markdown.trim() && videos.length) {
        markdown = "> This page embeds video content. See the Videos section below.\n\n" +
          videos.map((v) => "[Embedded video](" + v.url + ")").join("\n\n");
      }
    }

    return {
      title: crumb.title || cleanTitle(doc.title, type),
      type,
      course: crumb.course || "",
      course_id: opts.courseId || courseIdFromDoc(doc, cfg) || "",
      course_code: courseCode(crumb.course || ""),
      section: crumb.section || "",
      source_url: url,
      captured_at: new Date().toISOString(),
      markdown,
      videos,
      attachments,
      deadlines,
    };
  }

  async function extract() {
    const cfg = await loadConfig();
    return extractFrom(document, cfg, location.href, globalThis.htmlToMd, { baseUrl: location.href });
  }

  globalThis.HTUBridge = {
    detectType, pickContent, readBreadcrumb, metaFromBreadcrumb,
    cleanTitle, findVideos, findAttachments, findDeadlines, courseOutline, extractFrom,
    loadConfig, slug, courseCode, courseInfo, courseIdFromDoc,
  };

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _s, send) => {
      if (msg && msg.action === "extract") { extract().then(send).catch((e) => send({ error: String(e) })); return true; }
    });
  }
})();
