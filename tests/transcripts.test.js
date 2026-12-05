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
