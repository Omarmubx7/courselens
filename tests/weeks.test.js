"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../extension/lib/bundle.js");

const at = (n) => "https://elearning.htu.edu.jo/mod/page/view.php?id=" + n;
const crawl = (skipWeeks) => ({
  courseId: "1", courseTitle: "Networks", skipWeeks,
  pages: [
    { type: "course_home", title: "Networks", source_url: "https://elearning.htu.edu.jo/course/view.php?id=1",
      markdown: "## Week 1\n\n- [Intro](" + at(1) + ")\n\n## Week 2\n\n- [Routing](" + at(2) + ")\n- Lecture.pdf\n\n## Activities not read (type not supported)\n- Quiz (quiz)",
      videos: [], attachments: [], deadlines: [] },
    { type: "lecture", title: "Intro", source_url: at(1), markdown: "first week words", videos: [{ url: "https://player.vimeo.com/video/111" }], attachments: [], deadlines: [] },
    { type: "lecture", title: "Routing", source_url: at(2), markdown: "second week words", videos: [{ url: "https://player.vimeo.com/video/222" }], attachments: [], deadlines: [] },
    { type: "resource", title: "Lecture.pdf", source_url: "https://elearning.htu.edu.jo/pluginfile.php/9/Lecture.pdf", markdown: "pdf words", videos: [], attachments: [], deadlines: [] },
  ],
});

test("weeks are read from the course page outline", () => {
  assert.deepEqual(B.weeksOf(crawl()).map((w) => w.title), ["Week 1", "Week 2"]);
});

test("an unticked week is left out, with its videos and files, and the file says so", () => {
  assert.deepEqual(B.chosen(crawl(["Week 2"])).pages.map((p) => p.title), ["Networks", "Intro"]);
  const md = B.bundleMarkdown(crawl(["Week 2"]), {});
  assert.match(md, /first week words/);
  assert.doesNotMatch(md, /second week words|pdf words|video\/222/);
  assert.match(md, /left these parts out of this file on purpose: Week 2/);
});

test("with nothing unticked the whole course is kept", () => {
  const c = crawl([]);
  assert.equal(B.chosen(c), c);
  assert.match(B.bundleMarkdown(c, {}), /second week words/);
});

test("two weeks with a file of the same name: only the unticked week's file goes", () => {
  const file = (n) => ({ type: "resource", title: "Slides", activity_url: at(n), source_url: "https://elearning.htu.edu.jo/pluginfile.php/" + n + "/Slides.pdf", markdown: "slides " + n, videos: [] });
  const c = { skipWeeks: ["Week 1"], pages: [
    { type: "course_home", source_url: "x", markdown: "## Week 1\n\n- [Slides](" + at(1) + ")\n\n## Week 2\n\n- [Slides](" + at(2) + ")", videos: [] },
    file(1), file(2)] };
  assert.deepEqual(B.chosen(c).pages.slice(1).map((p) => p.markdown), ["slides 2"]);
});
