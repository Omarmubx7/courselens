// Which captured files need the local picture reader (OCR), shared by the
// service worker (runs the pass) and the bundle (prints the text).
// Pictures uploaded to eLearning, PDF pages that held almost no text, and PDFs
// whose text could not be read at all. Never the student's own submissions.
(function () {
  const FILE_RE = /https:\/\/[^\/\s)"'<>\]|]+\/(?:webservice\/)?pluginfile\.php\/[^\s)"'<>\]|]+/gi;
  const IMAGE_RE = /\.(png|jpe?g|gif|bmp|webp)$/i;
  const OWN_RE = /\/(assignsubmission_\w+|submission_files)\//;
  const THIN_RE = /almost no text on pages? ([\d, ]+)/;
  const GARBLED_RE = /garbled text on pages? ([\d, ]+)/;
  const FAILED_RE = /^> PDF (?:text could not be extracted|text extraction failed)/m;
  const MAX_JOBS = 80; // per course

  const PRES_RE = /[\uFB50-\uFDFF\uFE70-\uFEFF]/g;
  const STD_AR_RE = /[\u0600-\u06FF]/g;
  const PUA_REPL_RE = /[\uE000-\uF8FF\uFFFD]/g;
  const GLUED_RE = /[\uFB50-\uFDFF\uFE70-\uFEFF][A-Za-z0-9%&*+^~`|\\@]|[A-Za-z0-9%&*+^~`|\\@][\uFB50-\uFDFF\uFE70-\uFEFF]/g;

  function isGarbledText(text) {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    if (t.length < 40) return false;
    const nospace = t.replace(/\s+/g, "");
    if ((nospace.match(PUA_REPL_RE) || []).length / Math.max(1, nospace.length) > 0.05) return true;
    const pres = (t.match(PRES_RE) || []).length;
    const arTotal = pres + (t.match(STD_AR_RE) || []).length;
    if (pres >= 10 && arTotal > 0) {
      const ratio = pres / arTotal;
      if (ratio > 0.35 && ((t.match(GLUED_RE) || []).length >= 3 || ratio > 0.5)) return true;
    }
    return false;
  }

  function garbledPages(text) {
    const m = GARBLED_RE.exec(String(text || ""));
    return m ? m[1].split(/[ ,]+/).map(Number).filter((n) => n > 0) : null;
  }

  const path = (url) => String(url || "").split(/[?#]/)[0];
  const fileName = (url) => {
    let n = path(url).split("/").pop() || "file";
    try { n = decodeURIComponent(n); } catch (e) { /* keep raw */ }
    return n;
  };

  function fnv(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0");
  }

  function job(url, kind, pages) {
    const p = path(url);
    const id = "ocr_" + fnv(p + "#" + (pages ? pages.join(",") : "all"));
    return { id, url: p, name: fileName(p), kind, pages: pages || null };
  }

  function thinPages(text) {
    const m = THIN_RE.exec(String(text || ""));
    return m ? m[1].split(/[ ,]+/).map(Number).filter((n) => n > 0) : null;
  }

  const readable = (url) => /^https:\/\/[^\/]+\//.test(path(url)) && /\/pluginfile\.php\//.test(url) && !OWN_RE.test(url);

  // Jobs for one captured page, in the order they appear.
  function jobsFor(page) {
    if (!page) return [];
    const out = [];
    const seen = new Set();
    const add = (j) => { if (!seen.has(j.id)) { seen.add(j.id); out.push(j); } };

    // A PDF read with picture-only pages, garbled font encoding, or not read at all.
    const pdfJob = (text, url) => {
      if (!url || !readable(url)) return;
      const t = String(text || "");
      const head = t.split("\n")[0];
      const thin = /^PDF text \(/.test(t) ? thinPages(head) : null;
      const bad = /^PDF text \(/.test(t) ? garbledPages(head) : null;
      const merge = [...new Set([...(thin || []), ...(bad || [])])].sort((a, b) => a - b);
      if (merge.length) add(job(url, "pdf", merge));
      else if (FAILED_RE.test(t) || (/^PDF text \(/.test(t) && isGarbledText(t))) add(job(url, "pdf", null));
    };
    if (page.type === "resource") pdfJob(page.markdown, page.source_url);
    (page.files || []).forEach((f) => pdfJob(f.text, f.url));

    // Pictures: in the page text, its attachments, or the page itself.
    const urls = (String(page.markdown || "").match(FILE_RE) || [])
      .concat((page.attachments || []).map((a) => a && a.url), [page.source_url]);
    urls.forEach((u) => { if (u && readable(u) && IMAGE_RE.test(path(u))) add(job(u, "image", null)); });
    return out;
  }

  // Every job in a course, first page wins, capped.
  function collect(pages) {
    const seen = new Set();
    const out = [];
    (pages || []).forEach((p) => jobsFor(p).forEach((j) => {
      if (seen.has(j.id) || out.length >= MAX_JOBS) return;
      seen.add(j.id);
      out.push(Object.assign({ title: String((p && p.title) || j.name) }, j));
    }));
    return out;
  }

  const api = { jobsFor, collect, thinPages, garbledPages, isGarbledText, MAX_JOBS };
  globalThis.HTOcr = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
