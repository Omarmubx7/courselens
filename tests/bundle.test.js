const test = require("node:test");
const assert = require("node:assert/strict");
const { bundleMarkdown, courseVideoList, bundleStats } = require("../extension/lib/bundle");

const CRAWL = {
  courseId: "8356",
  courseTitle: "Networking-Fall/27 (All sections)",
  homeUrl: "https://elearning.htu.edu.jo/course/view.php?id=8356",
  pages: [
    {
      type: "lecture",
      title: "Key Concepts in Networking",
      section: "Week (1) : Introduction to Networking",
      source_url: "https://elearning.htu.edu.jo/mod/page/view.php?id=166948",
      captured_at: "2026-12-05T10:00:00.000Z",
      markdown: "Intro text.",
      videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/1098115072" }],
      attachments: [],
      deadlines: [],
    },
    {
      type: "resource",
      title: "Assignment Brief",
      source_url: "https://elearning.htu.edu.jo/pluginfile.php/9/Brief.pdf",
      captured_at: "2026-12-05T10:00:05.000Z",
      markdown: "",
      videos: [],
      attachments: [{ name: "Brief.pdf", url: "https://elearning.htu.edu.jo/pluginfile.php/9/Brief.pdf" }],
      deadlines: ["Due: 12 December 2026, 11:59 PM"],
    },
  ],
};

test("bundle has course front-matter, contents and every page", () => {
  const md = bundleMarkdown(CRAWL, { capturedAt: "2026-12-05T11:00:00.000Z" });
  assert.match(md, /^---\ntype: course_bundle\n/);
  assert.match(md, /course: "Networking-Fall\/27 \(All sections\)"/);
  assert.match(md, /course_id: 8356/);
  assert.match(md, /captured_at: 2026-12-05T11:00:00.000Z/);
  assert.match(md, /pages: 2/);
  assert.match(md, /## Contents/);
  assert.match(md, /1\. Key Concepts in Networking — https:\/\/elearning\.htu\.edu\.jo\/mod\/page\/view\.php\?id=166948/);
  assert.match(md, /## 1\. Key Concepts in Networking/);
  assert.match(md, /## 2\. Assignment Brief/);
  assert.match(md, /Intro text\./);
  assert.match(md, /- Video \(iframe\): https:\/\/player\.vimeo\.com\/video\/1098115072/);
  assert.match(md, /\*\*Deadline:\*\* Due: 12 December 2026, 11:59 PM/);
  assert.match(md, /- Attachment: \[Brief\.pdf\]\(https:\/\/elearning\.htu\.edu\.jo\/pluginfile\.php\/9\/Brief\.pdf\)/);
});

test("bundle embeds the context pack once, before the content", () => {
  const md = bundleMarkdown(CRAWL, { capturedAt: "2026-12-05T11:00:00.000Z", pack: "HTU context body" });
  assert.equal(md.match(/<!-- CONTEXT PACK -->/g).length, 1);
  assert.ok(md.indexOf("HTU context body") < md.indexOf("# Networking-Fall"));
});

test("bundle omits the pack when empty", () => {
  assert.doesNotMatch(bundleMarkdown(CRAWL, { pack: "  " }), /CONTEXT PACK/);
});

test("empty crawl still produces valid, non-crashing markdown", () => {
  const md = bundleMarkdown({ courseId: "1", pages: [] });
  assert.match(md, /pages: 0/);
  assert.match(md, /## Contents/);
});

test("course video list dedupes urls and skips empty pages", () => {
  const pages = CRAWL.pages.concat([{ title: "Dup", videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/1098115072" }] }]);
  const text = courseVideoList(pages);
  assert.equal(text.trim().split("\n").length, 1);
  assert.match(text, /^Key Concepts in Networking \| iframe \| https:\/\/player\.vimeo\.com/);
  assert.equal(courseVideoList([]), "");
});

test("stats count pages, videos, attachments and deadlines", () => {
  assert.deepEqual(bundleStats(CRAWL.pages), { pages: 2, videos: 1, attachments: 1, deadlines: 1 });
});

test("transcripts are embedded under their video and counted in front-matter", () => {
  const transcripts = {
    1098115072: { text: "We start with the OSI model.", source: "whisper:small" },
  };
  const md = bundleMarkdown(CRAWL, { transcripts });
  assert.match(md, /^transcripts: 1$/m);
  assert.match(md, /#### Transcript — Key Concepts in Networking/);
  assert.match(md, /_Source: whisper:small_/);
  assert.match(md, /We start with the OSI model\./);
  assert.ok(md.indexOf("We start with the OSI model.") < md.indexOf("## 2. Assignment Brief"));
});

test("a video without a transcript section falls back to the link only", () => {
  const md = bundleMarkdown(CRAWL, { transcripts: {} });
  assert.doesNotMatch(md, /#### Transcript/);
  assert.doesNotMatch(md, /^transcripts:/m);
  assert.match(md, /- Video \(iframe\): https:\/\/player\.vimeo\.com\/video\/1098115072/);
});
