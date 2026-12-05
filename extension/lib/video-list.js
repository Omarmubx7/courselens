// Builds a found_videos.txt-compatible line list: "name | tag | url".
// tools/transcripts/transcribe.py splits on "|" and keeps len==3 lines.
(function () {
  function videoListText(page) {
    const name = ((page && page.title) || "video").replace(/[|\r\n]+/g, " ").trim();
    const rows = ((page && page.videos) || []).map((v) => name + " | " + v.tag + " | " + v.url);
    return rows.length ? rows.join("\n") + "\n" : "";
  }
  globalThis.videoListText = videoListText;
  if (typeof module !== "undefined" && module.exports) module.exports = { videoListText };
})();
