// Turns a downloaded file's bytes into Markdown text for the study file.
// Used by the Teams reader (SharePoint files). Same readers and the same
// Firefox rule as the course crawl: PDFs are read in the background page there
// because pdf.js cannot run inside a Firefox content script.
(function () {
  // From the extension's own address: some Firefox builds lack content.fetch.
  const IS_FIREFOX = (() => { try { return /^moz-extension:/.test(chrome.runtime.getURL("")); } catch (e) { return false; } })() ||
    (typeof content !== "undefined" && !!content && typeof content.fetch === "function");
  const orBackground = (here, kind) => async (b) => {
    try { return await here(b, kind); } catch (e) {
      if (/permission denied|xray|dead object/i.test((e && e.message) || "")) return backgroundRead(b, kind);
      throw e;
    }
  };
  const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|mp3|m4a|wav)$/i;
  const PICTURE = /\.(png|jpe?g|gif|bmp|webp|svg|heic)$/i;

  // Firefox may hand over bytes it will not let us view directly: copy them.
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

  // What kind of reader a file needs: "pdf", an office/text kind, "video", "picture" or "".
  function kindOf(name) {
    if (/\.pdf$/i.test(name)) return "pdf";
    if (VIDEO.test(name)) return "video";
    if (PICTURE.test(name)) return "picture";
    return globalThis.HTFiles ? HTFiles.kind(name, "") || "" : "";
  }

  const pictureNote = (pages) => (pages && pages.length
    ? "; almost no text on page" + (pages.length > 1 ? "s " : " ") + pages.join(", ") + ", probably pictures you cannot see" : "");
  // Same note as content/crawl.js: broken Arabic font maps need EasyOCR.
  const garbledNote = (pages) => (pages && pages.length
    ? "; garbled text on page" + (pages.length > 1 ? "s " : " ") + pages.join(", ") + ", needs OCR" : "");

  // Comma/table files can be huge: keep the header and the first rows, say how many were cut.
  function headLines(bytes, n) {
    const text = new TextDecoder("utf-8").decode(bytes);
    const lines = text.split(/\r?\n/);
    const keep = lines.slice(0, n + 1);
    const more = Math.max(0, lines.filter((l) => l.trim()).length - keep.length);
    return "```\n" + keep.join("\n") + "\n```" + (more ? "\n\n_(first " + n + " rows of about " + (more + n) + "; the rest is not included)_" : "");
  }

  // -> { text, note }. text may be empty; note says why (shown to the student).
  async function fileText(bytes, name, opts) {
    const o = Object.assign({ csvRows: 25, textChars: 60000, extractPdf: null, extractFile: null }, opts || {});
    const kind = kindOf(name);
    if (kind === "video") return { text: "", note: "video: not transcribed yet" };
    if (kind === "picture") return { text: "", note: "picture: not read" };
    if (!kind) return { text: "", note: "type not read" };
    try {
      let md = "";
      let info = "";
      if (/\.csv$/i.test(name)) {
        md = headLines(bytes, o.csvRows);
      } else if (kind === "pdf") {
        const extract = o.extractPdf || (IS_FIREFOX ? (b) => backgroundRead(b, "pdf") : (globalThis.HTPdf && orBackground((b) => HTPdf.extractPdf(b), "pdf")));
        const ex = extract ? await extract(bytes) : null;
        if (ex && ex.markdown) {
          md = ex.markdown;
          info = "PDF text (" + ex.pages + "/" + ex.pageCount + " pages" + (ex.truncated ? ", truncated" : "") + pictureNote(ex.thinPages) + garbledNote(ex.garbledPages) + ")";
        }
      } else {
        const extract = o.extractFile || (IS_FIREFOX ? backgroundRead : (globalThis.HTFiles && orBackground((b, k) => HTFiles.extractFile(b, k), kind)));
        const ex = extract ? await extract(bytes, kind) : null;
        if (ex && ex.markdown) md = ex.markdown;
      }
      if (!md) return { text: "", note: "text could not be extracted" };
      if (md.length > o.textChars) md = md.slice(0, o.textChars) + "\n\n_(cut at " + o.textChars + " characters)_";
      return { text: (info ? info + ":\n\n" : "") + md, note: "" };
    } catch (e) {
      return { text: "", note: "text extraction failed: " + ((e && e.message) || e) };
    }
  }

  const api = { fileText, kindOf, headLines, ownBytes, backgroundRead, IS_FIREFOX };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.HTFileText = api;
})();
