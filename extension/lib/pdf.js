// PDF text extraction: content scripts get bytes from same-origin pluginfile.php URLs.
// pdfjs (vendor/pdfjs/pdf.min.js, loaded as a content script) does the parsing.
// The worker may be blocked in the isolated world; pdf.js falls back to its
// built-in fake worker, so extraction still works (just on this thread).
(function () {
  const DEFAULTS = { maxPages: 150, maxChars: 150000, maxFileBytes: 200 * 1024 * 1024 };

  // Pure: shape extracted page texts into a markdown body with caps. Exported for tests.
  function pdfMarkdown(pageTexts, opts) {
    const maxChars = (opts && opts.maxChars) || DEFAULTS.maxChars;
    const out = [];
    let chars = 0, pages = 0, truncated = false;
    for (let i = 0; i < (pageTexts || []).length; i++) {
      const t = String(pageTexts[i] || "").replace(/\s+/g, " ").trim();
      if (!t) continue;
      if (chars + t.length > maxChars) {
        const room = Math.max(0, maxChars - chars);
        if (room > 200) { out.push(t.slice(0, room)); chars += room; }
        truncated = true;
        pages++;
        break;
      }
      out.push(t);
      chars += t.length;
      pages++;
    }
    return { markdown: out.join("\n\n"), pages, truncated };
  }

  // pdf.js splits a line into pieces at font/kerning changes, often mid-word
  // ("scien" + "ce"). Joining every piece with a space broke words; instead use
  // the gap between pieces: touching pieces on the same line join directly.
  function joinItems(items) {
    let out = "";
    let prev = null;
    (items || []).forEach((it) => {
      const str = String((it && it.str) || "");
      if (!it || (!str && !it.hasEOL)) return;
      const t = it.transform || [1, 0, 0, 1, 0, 0];
      const size = Math.abs(t[3]) || it.height || 10;
      if (prev) {
        let sep = " ";
        if (!prev.eol && Math.abs(t[5] - prev.y) < size * 0.5) {
          const gap = t[4] - prev.end;
          if (gap < size * 0.12 && gap > -size) sep = "";
        }
        if (/\s$/.test(out) || /^\s/.test(str)) sep = "";
        out += sep;
      }
      out += str;
      prev = { end: t[4] + (it.width || 0), y: t[5], eol: !!it.hasEOL };
    });
    return out;
  }

  // Broken PDF ToUnicode CMaps map Arabic glyphs to Presentation Forms mixed with
  // ASCII symbols/digits. Detecting them routes the page to EasyOCR instead of
  // shipping silent gibberish as clean extracted text.
  const PRES_RE = /[\uFB50-\uFDFF\uFE70-\uFEFF]/g;
  const STD_AR_RE = /[\u0600-\u06FF]/g;
  const PUA_REPL_RE = /[\uE000-\uF8FF\uFFFD]/g;
  const GLUED_RE = /[\uFB50-\uFDFF\uFE70-\uFEFF][A-Za-z0-9%&*+^~`|\\@]|[A-Za-z0-9%&*+^~`|\\@][\uFB50-\uFDFF\uFE70-\uFEFF]/g;

  function isGarbledPage(text) {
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

  function garbled(pageTexts) {
    const out = [];
    (pageTexts || []).forEach((t, i) => {
      if (isGarbledPage(t)) out.push(i + 1);
    });
    return out;
  }

  // Page numbers with almost no words (diagram, screenshot). Page 1 is a title.
  function thin(pageTexts) {
    const out = [];
    (pageTexts || []).forEach((t, i) => {
      const n = String(t || "").replace(/\s+/g, " ").trim().length;
      if (n === 0 || (i > 0 && n < 60)) out.push(i + 1);
    });
    return out;
  }

  // Parsing a PDF on the page's own thread froze the course tab. Run it in a
  // worker made from our packaged copy; if the page refuses, parse here as before.
  let workerTried = false;
  async function startWorker(lib, url) {
    if (workerTried || typeof Worker !== "function" || typeof location === "undefined" || !/^https:$/.test(location.protocol)) return;
    workerTried = true;
    try {
      const code = await (await fetch(url)).text();
      const blob = new Blob([code, "\n;self.postMessage({ htuReady: 1 });"], { type: "text/javascript" });
      const worker = new Worker(URL.createObjectURL(blob), { type: "module" });
      const ready = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 5000);
        worker.onmessage = (e) => { if (e.data && e.data.htuReady) { clearTimeout(timer); resolve(true); } };
        worker.onerror = () => { clearTimeout(timer); resolve(false); };
      });
      worker.onmessage = worker.onerror = null;
      if (ready) lib.GlobalWorkerOptions.workerPort = worker;
      else worker.terminate();
    } catch (e) { /* the fake worker still extracts */ }
  }

  async function extractPdf(bytes, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const lib = globalThis.pdfjsLib;
    if (!lib) throw new Error("pdf.js is not loaded");
    if (!bytes || bytes.byteLength === 0) throw new Error("empty PDF payload");
    if (bytes.byteLength > o.maxFileBytes) throw new Error("PDF too large (> " + Math.round(o.maxFileBytes / 1048576) + " MB)");
    const getURL = (p) => { try { return chrome.runtime.getURL(p); } catch (e) { return p; } };
    try {
      lib.GlobalWorkerOptions.workerSrc = getURL("vendor/pdfjs/pdf.worker.min.mjs");
    } catch (e) { /* worker optional; fake worker will be used */ }
    await startWorker(lib, getURL("vendor/pdfjs/pdf.worker.min.mjs"));
    const doc = await lib.getDocument({
      data: new Uint8Array(bytes).slice(), // pdf.js takes this buffer away; keep the caller's for a retry
      isEvalSupported: false,
      useSystemFonts: true,
      standardFontDataUrl: getURL("vendor/pdfjs/standard_fonts/"),
    }).promise;
    const pageTexts = [];
    const pages = Math.min(doc.numPages, o.maxPages);
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pageTexts.push(joinItems(content.items));
    }
    const base = pdfMarkdown(pageTexts, o);
    const thinPages = thin(pageTexts);
    const garbledPages = garbled(pageTexts);
    const pageCount = doc.numPages;
    if (doc.destroy) await doc.destroy(); // give the memory back before the next file
    return { markdown: base.markdown, pages: base.pages, pageCount, truncated: base.truncated || pageCount > o.maxPages, thinPages, garbledPages };
  }

  globalThis.HTPdf = { extractPdf, pdfMarkdown, joinItems, thin, garbled, isGarbledPage };
  if (typeof module !== "undefined" && module.exports) module.exports = { pdfMarkdown, joinItems, thin, garbled, isGarbledPage };
})();
