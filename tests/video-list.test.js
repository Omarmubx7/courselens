const test = require("node:test");
const assert = require("node:assert/strict");
const { videoListText } = require("../extension/lib/video-list");
const { load, extract } = require("./helpers");

const BASE = "https://elearning.htu.edu.jo";

test("lecture sample exports a found_videos.txt line", () => {
  const url = BASE + "/mod/page/view.php?id=166948";
  const { w } = load(url, "lecture.html");
  const page = extract(w, url);
  const text = videoListText(page);
  const lines = text.trim().split("\n");
  assert.equal(lines.length, 1);
  const parts = lines[0].split("|").map((p) => p.trim());
  assert.equal(parts.length, 3);
  assert.equal(parts[0], "Key Concepts in Networking");
  assert.equal(parts[1], "iframe");
  assert.match(parts[2], /vimeo\.com\/video/);
});

test("empty video list produces empty text", () => {
  assert.equal(videoListText({ title: "Page", videos: [] }), "");
  assert.equal(videoListText({ title: "Page" }), "");
});

test("pipes and newlines in the title are flattened", () => {
  const text = videoListText({ title: "A | B\nC", videos: [{ tag: "a", url: "https://x" }] });
  assert.equal(text.trim().split("|").length, 3);
  assert.match(text, /^A\s+B C \| a \| https:\/\/x/);
});
