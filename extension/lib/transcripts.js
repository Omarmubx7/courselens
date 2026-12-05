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

  const api = { idFromUrl, hashFromUrl, isVimeo, collect, transcriptFor, cleanText };
  globalThis.HTTranscripts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
