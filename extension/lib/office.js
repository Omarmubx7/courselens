// Reads text from Word, PowerPoint, Excel and plain-text course files, locally.
// Office files are zip archives of XML; the browser's own DecompressionStream
// unpacks them, so no library is needed. No DOMParser: this also runs in the
// background page (Firefox hands files there).
(function () {
  const MAX_CHARS = 60000;
  const MAX_ENTRY = 15 * 1024 * 1024; // guards against zip bombs
  const TEXT_EXT = /^(txt|csv|md|py|java|js|ts|c|cpp|h|cs|sql|json|xml|php|ipynb|ps1|sh|ini|conf|log)$/;

  function ext(name) {
    let s = String(name || "").split(/[?#]/)[0];
    try { s = decodeURIComponent(s); } catch (e) { /* keep raw */ }
    const m = /\.([a-z0-9]{1,6})$/i.exec(s);
    return m ? m[1].toLowerCase() : "";
  }

  // "docx" | "pptx" | "xlsx" | "odf" | "rtf" | "html" | "epub" | "zip" | "text" | "pdf" | "" (not readable).
  function kind(url, contentType) {
    const e = ext(url);
    const t = String(contentType || "").toLowerCase();
    if (e === "pdf" || t.includes("application/pdf")) return "pdf";
    if (e === "docx" || t.includes("wordprocessingml")) return "docx";
    if (e === "pptx" || e === "ppsx" || t.includes("presentationml")) return "pptx";
    if (e === "xlsx" || t.includes("spreadsheetml")) return "xlsx";
    if (/^(odt|odp|ods)$/.test(e) || t.includes("opendocument")) return "odf";
    if (e === "rtf" || t.includes("rtf")) return "rtf";
    if (/^(doc|ppt|pps|xls)$/.test(e) || t.includes("application/msword") || t.includes("ms-powerpoint") || t.includes("ms-excel")) return "legacy";
    if (e === "epub" || t.includes("epub")) return "epub";
    if (e === "zip" || t.includes("application/zip") || t.includes("x-zip")) return "zip";
    if (e === "html" || e === "htm" || e === "xhtml") return "html";
    if (TEXT_EXT.test(e)) return "text";
    return "";
  }

  async function inflate(data) {
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    writer.write(data).catch(() => {});
    writer.close().catch(() => {});
    const reader = ds.readable.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_ENTRY) throw new Error("file is too large once unpacked");
      chunks.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    chunks.forEach((c) => { out.set(c, at); at += c.length; });
    return out;
  }

  // Reads the zip's central directory; entries are unpacked only when asked for.
  function openZip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65536); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("not a valid Office file");
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const entries = new Map();
    const utf8 = new TextDecoder();
    for (let i = 0; i < count && p + 46 <= bytes.length; i++) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      const method = view.getUint16(p + 10, true);
      const size = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true);
      const skip = view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
      const local = view.getUint32(p + 42, true);
      entries.set(utf8.decode(bytes.subarray(p + 46, p + 46 + nameLen)), { method, size, local });
      p += 46 + nameLen + skip;
    }
    async function raw(name) {
      const e = entries.get(name);
      if (!e) return new Uint8Array(0);
      const start = e.local + 30 + view.getUint16(e.local + 26, true) + view.getUint16(e.local + 28, true);
      const data = bytes.subarray(start, start + e.size);
      return e.method === 0 ? data : inflate(data);
    }
    return {
      names: [...entries.keys()],
      bytes: raw,
      async text(name) { return utf8.decode(await raw(name)); },
    };
  }

  const decode = (s) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()];
  });

  // Paragraphs and table rows from Word (w:) or PowerPoint (a:) XML.
  function xmlLines(xml) {
    const lines = [];
    let para = "", heading = 0, inText = false;
    let row = null, cell = [];
    const re = /<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(xml)) !== null) {
      if (m[5] !== undefined) { if (inText) para += decode(m[5]); continue; }
      const close = m[1] === "/", tag = m[2], attrs = m[3], selfClose = m[4] === "/";
      const local = tag.replace(/^[wa]:/, "");
      if (tag === "w:t" || tag === "a:t") inText = !close && !selfClose;
      else if (!close && (tag === "w:tab" || tag === "w:br" || tag === "a:br")) para += " ";
      else if (tag === "w:pStyle") { const h = /w:val="(?:Heading|heading)\s?(\d)"/.exec(attrs); if (h) heading = Number(h[1]); }
      else if (local === "tr") {
        if (!close) row = [];
        else if (row) { if (row.some(Boolean)) lines.push("| " + row.join(" | ") + " |"); row = null; }
      } else if (local === "tc") {
        if (!close) cell = [];
        else if (row) row.push(cell.join(" ").replace(/\|/g, "/"));
      } else if (local === "p" && (close || selfClose)) {
        const t = para.replace(/\s+/g, " ").trim();
        if (t) { if (row) cell.push(t); else lines.push((heading ? "#### " : "") + t); }
        para = ""; heading = 0;
      }
    }
    return lines;
  }

  const byNumber = (a, b) => Number((/(\d+)\.xml$/.exec(a) || [0, 0])[1]) - Number((/(\d+)\.xml$/.exec(b) || [0, 0])[1]);

  // Relationship id -> target path inside the zip.
  async function rels(zip, path) {
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    const xml = await zip.text(dir + "_rels/" + path.slice(dir.length) + ".rels");
    const out = {};
    (xml.match(/<Relationship\b[^>]*>/g) || []).forEach((r) => {
      const id = /\bId="([^"]+)"/.exec(r), target = /\bTarget="([^"]+)"/.exec(r);
      if (!id || !target) return;
      const parts = (target[1][0] === "/" ? target[1].slice(1) : dir + target[1]).split("/");
      const clean = [];
      parts.forEach((p) => { if (p === "..") clean.pop(); else if (p !== ".") clean.push(p); });
      out[id[1]] = clean.join("/");
    });
    return out;
  }

  async function pptx(zip) {
    // Presentation order can differ from the slide file numbers.
    const map = await rels(zip, "ppt/presentation.xml");
    let slides = ((await zip.text("ppt/presentation.xml")).match(/<p:sldId\b[^>]*>/g) || [])
      .map((s) => map[(/r:id="([^"]+)"/.exec(s) || [])[1]]).filter(Boolean);
    if (!slides.length) slides = zip.names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(byNumber);
    const out = [];
    for (let i = 0; i < slides.length; i++) {
      const lines = xmlLines(await zip.text(slides[i]));
      const targets = Object.values(await rels(zip, slides[i]));
      // SmartArt keeps its words in a separate file, not in the slide.
      for (const t of targets.filter((n) => /diagrams\/data\d*\.xml$/.test(n))) lines.push(...xmlLines(await zip.text(t)));
      // A slide that is only a picture or chart must not vanish silently.
      const visual = targets.some((t) => /media\/[^/]+\.(png|jpe?g|gif|bmp|tiff?|svg|emf|wmf|webp)$|charts\/|diagrams\/|embeddings\//i.test(t));
      const notesPath = targets.find((t) => /notesSlides\//.test(t));
      const notes = notesPath ? xmlLines(await zip.text(notesPath)).filter((l) => !/^\d+$/.test(l)) : [];
      if (!lines.length && visual) lines.push("_(only a picture or diagram: not readable here; ask the student what it shows)_");
      if (!lines.length && !notes.length) continue;
      out.push("**Slide " + (i + 1) + "**\n" + lines.join("\n") + (notes.length ? "\n_Speaker notes:_ " + notes.join(" ") : ""));
    }
    return { text: out.join("\n\n"), detail: slides.length + " slides" };
  }

  async function xlsx(zip) {
    const shared = ((await zip.text("xl/sharedStrings.xml")).match(/<si>[\s\S]*?<\/si>/g) || [])
      .map((si) => decode((si.match(/<t[^>]*>[^<]*<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, "")).join("")));
    const names = ((await zip.text("xl/workbook.xml")).match(/<sheet\b[^>]*>/g) || [])
      .map((s) => decode((/\bname="([^"]*)"/.exec(s) || [])[1] || ""));
    const sheets = zip.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(byNumber);
    const out = [];
    for (let i = 0; i < sheets.length; i++) {
      const rows = [];
      const xml = await zip.text(sheets[i]);
      (xml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || []).slice(0, 300).forEach((row) => {
        const cells = [];
        const re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
        let c;
        while ((c = re.exec(row)) !== null) {
          const body = c[2] || "";
          const v = (/<v>([^<]*)<\/v>/.exec(body) || [])[1];
          let value = "";
          if (/\bt="s"/.test(c[1])) value = shared[Number(v)] || "";
          else if (/\bt="inlineStr"/.test(c[1])) value = decode(body.replace(/<[^>]+>/g, ""));
          else if (v !== undefined) value = decode(v);
          if (value) cells.push(value.replace(/\s+/g, " ").replace(/\|/g, "/"));
        }
        if (cells.length) rows.push("| " + cells.join(" | ") + " |");
      });
      if (rows.length) out.push("**Sheet: " + (names[i] || i + 1) + "**\n" + rows.join("\n"));
    }
    return { text: out.join("\n\n"), detail: sheets.length + " sheets" };
  }

  // OpenDocument (LibreOffice) content.xml: paragraphs, headings, table rows.
  function odfLines(xml) {
    const lines = [];
    let para = "", depth = 0, row = null, cell = [];
    const re = /<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(xml)) !== null) {
      if (m[5] !== undefined) { if (depth) para += decode(m[5]); continue; }
      const close = m[1] === "/", tag = m[2], selfClose = m[4] === "/";
      if (tag === "text:p" || tag === "text:h") {
        if (!close && !selfClose) { depth++; continue; }
        if (close) depth = Math.max(0, depth - 1);
        const t = para.replace(/\s+/g, " ").trim();
        if (t && !depth) { if (row) cell.push(t); else lines.push((tag === "text:h" ? "#### " : "") + t); para = ""; }
      } else if (tag === "text:s" || tag === "text:tab" || tag === "text:line-break") para += " ";
      else if (tag === "table:table-row") {
        if (!close) row = [];
        else if (row) { if (row.some(Boolean)) lines.push("| " + row.join(" | ") + " |"); row = null; }
      } else if (tag === "table:table-cell") {
        if (!close && !selfClose) cell = [];
        else if (close && row) row.push(cell.join(" ").replace(/\|/g, "/"));
      } else if (tag === "draw:page" && !close) lines.push("**Slide " + (lines.filter((l) => /^\*\*Slide /.test(l)).length + 1) + "**");
    }
    return lines;
  }

  // RTF: drop control words and hidden groups, keep the text.
  function rtfText(src) {
    let s = String(src);
    s = s.replace(/\{\\\*[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, "");
    s = s.replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|pict)[\s\S]*?\}\}?/g, "");
    s = s.replace(/\\par[d]?\b ?|\\line\b ?|\\row\b ?/g, "\n").replace(/\\tab\b ?|\\cell\b ?/g, " ");
    s = s.replace(/\\u(-?\d+)\??/g, (x, n) => String.fromCharCode(Number(n) < 0 ? Number(n) + 65536 : Number(n)));
    s = s.replace(/\\'([0-9a-f]{2})/gi, (x, h) => String.fromCharCode(parseInt(h, 16)));
    s = s.replace(/\\[a-z]+-?\d* ?/gi, "").replace(/\\([{}\\])/g, "$1").replace(/[{}]/g, "");
    return s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  }

  // HTML without a DOM (this also runs in the background page).
  function htmlText(src) {
    let s = String(src).replace(/<(script|style|head|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ");
    s = s.replace(/<h([1-6])\b[^>]*>/gi, "\n#### ").replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|pre)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n").replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/t[dh]>/gi, " | ").replace(/<[^>]+>/g, "");
    s = s.replace(/&nbsp;/gi, " ");
    return decode(s).split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).filter((l) => l && l !== "- " && l !== "####").join("\n");
  }

  // EPUB: chapters in reading order (container -> package -> spine).
  async function epub(zip) {
    const container = await zip.text("META-INF/container.xml");
    const opfPath = (/full-path="([^"]+)"/.exec(container) || [])[1] || zip.names.find((n) => /\.opf$/i.test(n)) || "";
    const opf = opfPath ? await zip.text(opfPath) : "";
    const dir = opfPath.slice(0, opfPath.lastIndexOf("/") + 1);
    const items = {};
    (opf.match(/<item\b[^>]*>/g) || []).forEach((i) => {
      const id = /\bid="([^"]+)"/.exec(i), href = /\bhref="([^"]+)"/.exec(i);
      if (id && href) items[id[1]] = dir + decodeURIComponent(href[1]);
    });
    let order = (opf.match(/<itemref\b[^>]*>/g) || []).map((r) => items[(/idref="([^"]+)"/.exec(r) || [])[1]]).filter(Boolean);
    if (!order.length) order = zip.names.filter((n) => /\.x?html?$/i.test(n)).sort();
    const parts = [];
    let size = 0;
    for (const p of order) {
      if (size > MAX_CHARS) break;
      const t = htmlText(await zip.text(p));
      if (t) { parts.push(t); size += t.length; }
    }
    return { text: parts.join("\n\n"), detail: order.length + " chapters" };
  }

  // ZIP: list everything, read what this file can read (one level deep).
  async function zipFiles(zip) {
    const files = zip.names.filter((n) => !/\/$/.test(n) && !/(^|\/)(__MACOSX|\.DS_Store)/.test(n));
    const out = ["Contents: " + files.length + " files", files.slice(0, 60).map((n) => "- " + n).join("\n") + (files.length > 60 ? "\n- …" : "")];
    let size = 0, read = 0;
    for (const n of files) {
      const k = kind(n, "");
      if (!k || k === "zip" || k === "pdf" || size > MAX_CHARS || read >= 20) continue;
      try {
        const inner = await extractFile(await zip.bytes(n), k);
        if (inner.markdown) { out.push("**" + n + "**\n" + inner.markdown); size += inner.markdown.length; read++; }
      } catch (e) { /* skip one bad entry */ }
    }
    return { text: out.join("\n\n"), detail: files.length + " files, " + read + " read" };
  }

  // Returns { markdown, truncated }; markdown starts "File text (<kind>…):".
  // Old Word/PowerPoint/Excel files (.doc .ppt .xls) have no clean text layer. Pull out the
  // readable runs of characters (8-bit and 16-bit, Latin and Arabic). Rough, so it is labelled.
  function legacyText(data) {
    const found = [];
    const ok16 = (c) => (c >= 0x20 && c < 0x7f) || c === 0x0a || c === 0x0d || c === 0x09 || (c >= 0x0600 && c <= 0x06ff) || (c >= 0xa0 && c <= 0x24f);
    // 8-bit runs
    let start = -1;
    for (let i = 0; i <= data.length; i++) {
      const c = i < data.length ? data[i] : 0;
      const printable = (c >= 0x20 && c < 0x7f) || c === 0x0d || c === 0x0a || c === 0x09;
      if (printable && start < 0) start = i;
      if (!printable && start >= 0) {
        if (i - start >= 16) found.push({ at: start, s: String.fromCharCode(...data.subarray(start, i)) });
        start = -1;
      }
    }
    // 16-bit little-endian runs, at both alignments
    for (const phase of [0, 1]) {
      let from = -1, buf = [];
      const end = () => { if (buf.length >= 8) found.push({ at: from, s: String.fromCharCode(...buf) }); buf = []; from = -1; };
      for (let i = phase; i + 1 < data.length; i += 2) {
        const c = data[i] | (data[i + 1] << 8);
        if (ok16(c)) { if (from < 0) from = i; buf.push(c); } else end();
      }
      end();
    }
    found.sort((a, b) => a.at - b.at);
    const seen = new Set();
    const lines = [];
    found.forEach(({ s }) => {
      const t = s.replace(/[\r\t]+/g, " ").replace(/\s+/g, " ").trim();
      // Real sentences have spaces and mostly letters; skip codes, paths and binary look-alikes.
      const letters = (t.match(/[A-Za-z\u0600-\u06ff]/g) || []).length;
      if (t.length < 8 || letters < t.length * 0.6 || !/\s/.test(t) || seen.has(t)) return;
      seen.add(t);
      lines.push(t);
    });
    return lines.join("\n");
  }

  async function extractFile(bytes, fileKind) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let result;
    const plain = () => new TextDecoder().decode(data.subarray(0, MAX_CHARS * 4));
    if (fileKind === "legacy") result = { text: legacyText(data), detail: "rough text from an old file format: may contain noise or miss parts" };
    else if (fileKind === "text") result = { text: plain(), detail: "" };
    else if (fileKind === "html") result = { text: htmlText(new TextDecoder().decode(data)), detail: "" };
    else if (fileKind === "rtf") result = { text: rtfText(new TextDecoder("latin1").decode(data)), detail: "" };
    else {
      const zip = openZip(data);
      if (fileKind === "docx") result = { text: xmlLines(await zip.text("word/document.xml")).join("\n"), detail: "" };
      else if (fileKind === "pptx") result = await pptx(zip);
      else if (fileKind === "xlsx") result = await xlsx(zip);
      else if (fileKind === "odf") result = { text: odfLines(await zip.text("content.xml")).join("\n"), detail: "" };
      else if (fileKind === "epub") result = await epub(zip);
      else if (fileKind === "zip") result = await zipFiles(zip);
      else throw new Error("unsupported file type");
    }
    let text = result.text.trim();
    if (!text) return { markdown: "", truncated: false };
    const truncated = text.length > MAX_CHARS;
    if (truncated) text = text.slice(0, MAX_CHARS);
    const head = "File text (" + fileKind + (result.detail ? ", " + result.detail : "") + (truncated ? ", truncated" : "") + "):";
    return { markdown: head + "\n\n" + (fileKind === "text" ? "```\n" + text + "\n```" : text), truncated };
  }

  const api = { kind, extractFile, xmlLines };
  globalThis.HTFiles = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
