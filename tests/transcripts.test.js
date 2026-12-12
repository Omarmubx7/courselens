const test = require("node:test");
const assert = require("node:assert/strict");
const { idFromUrl, hashFromUrl, isVimeo, collect, transcriptFor, cleanText, transcriptPack } = require("../extension/lib/transcripts");

test("vimeo ids are read from embeds and plain links", () => {
  assert.equal(idFromUrl("https://player.vimeo.com/video/1098115072?h=30930f4e7c&badge=0"), "1098115072");
  assert.equal(idFromUrl("https://vimeo.com/1098115072"), "1098115072");
  assert.equal(idFromUrl("https://www.youtube.com/watch?v=abc"), "");
  assert.equal(idFromUrl(""), "");
  assert.equal(idFromUrl(null), "");
});

test("video files uploaded to eLearning get a stable id and their file name", () => {
  const mp4 = "https://elearning.htu.edu.jo/pluginfile.php/260451/mod_label/intro/Onion%20Model.mp4";
  const id = idFromUrl(mp4);
  assert.match(id, /^file_[0-9a-f]{8}$/);
  assert.equal(idFromUrl(mp4 + "?forcedownload=1"), id);
  assert.equal(idFromUrl("https://other.site/pluginfile.php/1/x.mp4"), "");
  assert.equal(idFromUrl("https://elearning.htu.edu.jo/pluginfile.php/1/x.pdf"), "");
  assert.equal(isVimeo(mp4), false);
  const out = collect([{ title: "Course home", videos: [{ url: mp4 }, { url: mp4 }] }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].file, true);
  assert.equal(out[0].title, "Onion Model.mp4");
});

test("unlisted hash is extracted for the player url", () => {
  assert.equal(hashFromUrl("https://player.vimeo.com/video/1?h=30930f4e7c&badge=0"), "30930f4e7c");
  assert.equal(hashFromUrl("https://player.vimeo.com/video/1"), "");
});

test("collect dedupes videos across pages and keeps the page title", () => {
  const pages = [
    { title: "One", videos: [{ url: "https://player.vimeo.com/video/1" }] },
    { title: "Two", videos: [{ url: "https://player.vimeo.com/video/1" }, { url: "https://player.vimeo.com/video/2?h=abc" }] },
    { title: "No video", videos: [] },
    { title: "YouTube", videos: [{ url: "https://youtu.be/x" }] },
  ];
  const out = collect(pages);
  assert.deepEqual(out.map((v) => v.id), ["1", "2"]);
  assert.equal(out[1].hash, "abc");
  assert.equal(out[0].title, "One");
  assert.equal(isVimeo("https://vimeo.com/1"), true);
  assert.equal(isVimeo("https://youtu.be/x"), false);
});

test("transcriptFor matches any link shape of the same video", () => {
  const transcripts = { 1098115072: { text: "hello" } };
  assert.equal(transcriptFor(transcripts, "https://player.vimeo.com/video/1098115072?h=x").text, "hello");
  assert.equal(transcriptFor(transcripts, "https://vimeo.com/1"), null);
});

test("cleanText collapses caption line breaks", () => {
  assert.equal(cleanText("  hello\n\nworld\tagain  "), "hello world again");
});

test("transcriptPack keeps order, marks missing transcripts and counts them", () => {
  const videos = collect([
    { title: "Intro", videos: [{ url: "https://player.vimeo.com/video/10?h=x" }] },
    { title: "Routing", videos: [{ url: "https://player.vimeo.com/video/20" }] },
  ]);
  const out = transcriptPack(videos, { 10: { text: "hello class", source: "whisper:small" } }, {
    title: "Networking-Fall/27 (All sections)",
    courseId: "8356",
    sourceUrl: "https://elearning.htu.edu.jo/course/view.php?id=8356",
    capturedAt: "2026-12-05T00:00:00.000Z",
  });
  assert.equal(out.total, 2);
  assert.equal(out.transcribed, 1);
  assert.match(out.markdown, /^type: transcripts$/m);
  assert.match(out.markdown, /^transcribed: 1$/m);
  assert.match(out.markdown, /captured_at: 2026-12-05T00:00:00.000Z/);
  assert.match(out.markdown, /## 1\. Intro\n\n- Transcript: whisper:small\n\nhello class/);
  assert.match(out.markdown, /## 2\. Routing\n\n- Transcript: not captured yet/);
  assert.match(out.markdown, /"Networking-Fall\/27 \(All sections\)"/);
});
