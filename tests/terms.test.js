const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../extension/lib/terms.js");
const { bundleMarkdown } = require("../extension/lib/bundle.js");

const SLIDES = "A router connects networks. Router and network address. Network protocol, address, protocol. The ubuntu server. ubuntu server.";

test("English terms written in Arabic letters come back from the course words", () => {
  const g = T.glossary(SLIDES);
  assert.equal(T.restore("الراوتر بوصل النتويرك", g), "الrouter بوصل الnetwork");
  // "أدرس" is "I study": a real Arabic word, even though its consonants spell "address".
  assert.equal(T.restore("أدرس البروتوكول", g), "أدرس الprotocol");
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
  assert.match(file("youtube-captions"), /\(youtube-captions\)\s+الراوتر/);
});

test("look-alike Arabic words are refused: vowel places, inner hamza, the w sound", () => {
  const g = T.glossary("sent sent website website finite finite server server switch switch");
  const arabic = "سنوات البوست فإنت";
  assert.equal(T.restore(arabic, g), arabic);
  assert.equal(T.restore("السيرفر سويتش", g), "الserver switch");
});

test("an Arabic 'and' or plural around the English word is kept", () => {
  const g = T.glossary("router router port port destination destination");
  assert.equal(T.restore("وروتر البورتات ودستانيشن", g), "وrouter الports وdestination");
});

test("a phrase the recogniser got stuck on is written once; normal repetition stays", () => {
  assert.equal(T.unloop("then data link data link data link data link data link ends"), "then data link ends");
  assert.equal(T.unloop("no no no stop"), "no no no stop");
});

test("words that only appear in attached files are restored too", () => {
  const url = "https://player.vimeo.com/video/1098115072";
  const crawl = { courseId: "1", pages: [{ type: "lecture", title: "L", markdown: "", videos: [{ url }], files: [{ name: "s.pptx", url: "x", text: "router router" }] }] };
  assert.match(bundleMarkdown(crawl, { transcripts: { 1098115072: { text: "الراوتر", source: "whisper:small" } } }), /الrouter/);
});

test("a long sentence stuck on repeat is collapsed too", () => {
  const s = "ونحن نقوم بعمل سبنثين لكي تكون مطلوب منك عدد معين من الhost";
  assert.equal(require("../extension/lib/terms.js").unloop(Array(9).fill(s).join(" ")), s);
});
