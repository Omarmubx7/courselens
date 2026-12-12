// Transcript helpers shared by the service worker, popup and tests.
// Video identifiers are the stable cache key: a re-crawl or another course
// reuses the transcript instead of running Whisper again.
(function () {
  const ID_RE = /(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/i;
  // Video/audio files uploaded to Moodle itself (e.g. a label's "Onion Model.mp4").
  // The background downloads them with the student's session and hands the
  // bytes to the local helper; the helper never fetches them itself.
  const MEDIA_RE = /^https:\/\/elearning\.htu\.edu\.jo\/(?:pluginfile|draftfile|webservice\/pluginfile)\.php\/[^?#]*\.(mp4|m4v|webm|mov|mkv|avi|mp3|m4a|wav|ogg|oga|aac|flac)(?:[?#]|$)/i;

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
        out.push({ id, hash: file ? "" : hashFromUrl(v.url), url: v.url, title, file });
      });
    });
    return out;
  }

  function transcriptFor(transcripts, url) {
    const id = idFromUrl(url);
    return id && transcripts ? transcripts[id] || null : null;
  }

  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  // One markdown file with just the transcript of each video, in crawl order.
  // Videos without a cached transcript are listed but flagged, never silently dropped.
  function transcriptPack(videos, byId, opts) {
    opts = opts || {};
    const list = videos || [];
    const found = byId || {};
    const capturedAt = opts.capturedAt || new Date().toISOString();
    const transcribed = list.filter((v) => found[v.id] && found[v.id].text).length;
    const out = [
      "---",
      "type: transcripts",
      "course: " + JSON.stringify(String(opts.title || "")),
      "course_id: " + String(opts.courseId || ""),
      "source_url: " + (opts.sourceUrl || ""),
      "captured_at: " + capturedAt,
      "videos: " + list.length,
      "transcribed: " + transcribed,
      "---",
      "",
      "# " + (String(opts.title || "Course") || "Course") + " — lecture transcripts",
      "",
    ];
    list.forEach((v, i) => {
      const rec = found[v.id];
      out.push("## " + (i + 1) + ". " + cleanText(v.title), "");
      if (rec && rec.text) {
        out.push("- Transcript: " + (rec.source || "whisper"), "", cleanText(rec.text), "");
      } else {
        out.push("- Transcript: not captured yet, so its words are not in this file.", "");
      }
      out.push("---", "");
    });
    return { markdown: out.join("\n").replace(/\n---\n$/, "\n"), transcribed, total: list.length };
  }

  const api = { idFromUrl, hashFromUrl, isVimeo, isFile, mediaPath, collect, transcriptFor, cleanText, transcriptPack };
  globalThis.HTTranscripts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
