const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../extension/lib/terms.js");
const { bundleMarkdown } = require("../extension/lib/bundle.js");

const SLIDES = "A router connects networks. Router and network address. Network protocol, address, protocol. The ubuntu server. ubuntu server.";

test("English terms written in Arabic letters come back from the course words", () => {
  const g = T.glossary(SLIDES);
  assert.equal(T.restore("الراوتر بوصل النتويرك", g), "الrouter بوصل الnetwork");
  assert.equal(T.restore("أدرس البروتوكول", g), "address الprotocol");
});

test("real Arabic words are left alone", () => {
  const g = T.glossary(SLIDES);
  const arabic = "البيانات اللي بتكون عندنا على الشبكة";
  assert.equal(T.restore(arabic, g), arabic);
});

test("the study file restores terms in machine transcripts only", () => {
  const url = "https://player.vimeo.com/video/1098115072";
  const crawl = { courseId: "1", pages: [{ type: "lecture", title: "Routing", markdown: SLIDES, videos: [{ url }] }] };
  const file = (source) => bundleMarkdown(crawl, { transcripts: { 1098115072: { text: "الراوتر", source } } });
  assert.match(file("whisper:small"), /English terms restored from the course\)\s+الrouter/);
  assert.match(file("vimeo-captions"), /\(vimeo-captions\)\s+الراوتر/);
});
