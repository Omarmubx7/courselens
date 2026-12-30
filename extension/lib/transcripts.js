// Transcript helpers shared by the service worker, popup and tests.
// Video identifiers are the stable cache key: a re-crawl or another course
// reuses the transcript instead of running Whisper again.
(function () {
  const ID_RE = /(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/i;
  // Video/audio files uploaded to Moodle itself (e.g. a label's "Onion Model.mp4").
  // The background downloads them with the student's session and hands the
  // bytes to the local helper; the helper never fetches them itself.
  // Google Drive video (a file shared by link): id is prefixed so it never clashes with a Vimeo number.
  const DRIVE_RE = /(?:drive|docs)\.google\.com\/(?:file\/d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})/i;
  // YouTube, and lecture platforms the downloader knows (public recordings only).
  const YT_RE = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/|youtube-nocookie\.com\/embed\/)([\w-]{11})/i;
  const EXT_RE = /^https:\/\/(?:[\w-]+\.)*(?:panopto\.(?:com|eu)|kaltura\.com|echo360\.(?:org|net)(?:\.\w+)?|zoom\.us)\/[^\s"'<>]*/i;
  const ytId = (url) => { const m = YT_RE.exec(String(url || "")); return m ? m[1] : ""; };
  const extUrl = (url) => { const m = EXT_RE.exec(String(url || "")); return m ? m[0].split("#")[0] : ""; };
  const hashOf = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
  const driveId = (url) => { const m = DRIVE_RE.exec(String(url || "")); return m ? m[1] : ""; };
  const MEDIA_RE = /^https:\/\/[^\/?#]+\/(?:pluginfile|draftfile|webservice\/pluginfile)\.php\/[^?#]*\.(mp4|m4v|webm|mov|mkv|avi|mp3|m4a|wav|ogg|oga|aac|flac)(?:[?#]|$)/i;

  function mediaPath(url) {
    const s = String(url || "");
    return MEDIA_RE.test(s) ? s.split(/[?#]/)[0] : "";
  }

  // Stable id from the file address (FNV-1a), so a re-crawl reuses the transcript.
  function fileId(path) {
    let h = 0x811c9dc5;
    for (let i = 0; i < path.length; i++) { h ^= path.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return "file_" + h.toString(16).padStart(8, "0");
  }

  function idFromUrl(url) {
    const m = ID_RE.exec(String(url || ""));
    if (m) return m[1];
    const g = driveId(url);
    if (g) return "gd_" + g;
    const y = ytId(url);
    if (y) return "yt_" + y;
    const e = extUrl(url);
    if (e) return "u_" + hashOf(e);
    const p = mediaPath(url);
    return p ? fileId(p) : "";
  }

  function isFile(url) {
    return !!mediaPath(url) && !ID_RE.test(String(url || ""));
  }

  function hashFromUrl(url) {
    const m = /[?&]h=([0-9a-z]+)/i.exec(String(url || ""));
    return m ? m[1] : "";
  }

  function isVimeo(url) {
    return ID_RE.test(String(url || ""));
  }

  // Unique Vimeo videos in crawl order, with the page title for progress text.
  function collect(pages) {
    const seen = new Set();
    const out = [];
    (pages || []).forEach((p) => {
      (p.videos || []).forEach((v) => {
        const id = idFromUrl(v && v.url);
        if (!id || seen.has(id)) return;
        seen.add(id);
        const file = isFile(v.url);
        let title = String((p && p.title) || "video");
        if (file) {
          let name = mediaPath(v.url).split("/").pop();
          try { name = decodeURIComponent(name); } catch (e) { /* keep raw */ }
          title = name || title;
        }
        out.push({ id, hash: file ? "" : hashFromUrl(v.url), url: v.url, title, file, drive: /^gd_/.test(id), yt: /^yt_/.test(id), page: /^u_/.test(id) ? extUrl(v.url) : "" });
      });
    });
    return out;
  }

  function transcriptFor(transcripts, url) {
    const id = idFromUrl(url);
    return id && transcripts ? transcripts[id] || null : null;
  }

  // Captions arrive with HTML bits ("&rlm;" direction marks) that mean nothing to the AI.
  function cleanText(text) {
    return String(text || "")
      .replace(/&(?:rlm|lrm);|[\u200e\u200f\u202a-\u202e]/g, "")
      .replace(/\uFFFD/g, "")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
      .replace(/\s+/g, " ").trim();
  }

  const api = { idFromUrl, hashFromUrl, isVimeo, isFile, mediaPath, collect, transcriptFor, cleanText };
  globalThis.HTTranscripts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
