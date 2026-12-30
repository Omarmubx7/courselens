const test = require("node:test");
const assert = require("node:assert/strict");
const { idFromUrl, hashFromUrl, isVimeo, collect, transcriptFor, cleanText } = require("../extension/lib/transcripts");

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
  // any Moodle site is read; the background only fetches files from the course's own site
  assert.match(idFromUrl("https://elearning.zu.edu.jo/pluginfile.php/1/x.mp4"), /^file_/);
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


test("cleanText drops the replacement characters Whisper sometimes emits", () => {
  const { cleanText } = require("../extension/lib/transcripts");
  assert.equal(cleanText("الحر\uFFFD عن الخط \uFFFD ok"), "الحر عن الخط ok");
});
