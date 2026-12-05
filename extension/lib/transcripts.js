// Transcript helpers shared by the service worker, popup and tests.
// Video identifiers are the stable cache key: a re-crawl or another course
// reuses the transcript instead of running Whisper again.
(function () {
  const ID_RE = /(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/i;

  function idFromUrl(url) {
    const m = ID_RE.exec(String(url || ""));
    return m ? m[1] : "";
  }

  function hashFromUrl(url) {
    const m = /[?&]h=([0-9a-z]+)/i.exec(String(url || ""));
    return m ? m[1] : "";
  }

  function isVimeo(url) {
    return !!idFromUrl(url);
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
        out.push({ id, hash: hashFromUrl(v.url), url: v.url, title: String((p && p.title) || "video") });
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
      out.push("- Video: " + v.url);
      if (rec && rec.text) {
        out.push("- Transcript: " + (rec.source || "whisper"), "", cleanText(rec.text), "");
      } else {
        out.push("- Transcript: not captured yet", "");
      }
      out.push("---", "");
    });
    return { markdown: out.join("\n").replace(/\n---\n$/, "\n"), transcribed, total: list.length };
  }

  const api = { idFromUrl, hashFromUrl, isVimeo, collect, transcriptFor, cleanText, transcriptPack };
  globalThis.HTTranscripts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
