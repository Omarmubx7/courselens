const test = require("node:test");
const assert = require("node:assert/strict");
const { load, extract, fromHtml, CFG } = require("./helpers");

const BASE = "https://elearning.htu.edu.jo";

test("page-type detection from URL patterns", () => {
  const { w } = load(BASE + "/my/", "course_home.html");
  const cases = [
    ["/course/view.php?id=8356", "course_home"],
    ["/mod/page/view.php?id=1", "lecture"],
    ["/mod/url/view.php?id=2", "link"],
    ["/mod/assign/view.php?id=3", "assignment"],
    ["/mod/quiz/view.php?id=4", "quiz"],
    ["/mod/forum/view.php?id=5", "forum"],
    ["/mod/resource/view.php?id=6", "resource"],
    ["/pluginfile.php/1/mod_resource/content/1/brief.pdf", "resource"],
    ["/grade/report/user/index.php?id=8356", "grades"],
    ["/my/", "other"],
  ];
  for (const [path, expected] of cases) {
    assert.equal(w.CourseLens.detectType(CFG, BASE + path), expected, path);
  }
});

test("course home: clean outline of sections and activities", () => {
  const { w } = load(BASE + "/course/view.php?id=8356", "course_home.html");
  const page = extract(w, BASE + "/course/view.php?id=8356");
  assert.equal(page.type, "course_home");
  assert.equal(page.title, "Networking-Fall/27 (All sections)");
  assert.match(page.markdown, /## Week \(1\) : Introduction to Networking/);
  assert.match(page.markdown, /- \[Key Concepts in Networking\]\(https:\/\/elearning\.htu\.edu\.jo\/mod\/page\/view\.php\?id=166948\)/);
  assert.doesNotMatch(page.markdown, /Jump to/);
  assert.doesNotMatch(page.markdown, /Mark as done/);
});

test("lecture page: title, breadcrumb metadata, Vimeo video detected", () => {
  const url = BASE + "/mod/page/view.php?id=166948";
  const { w } = load(url, "lecture.html");
  const page = extract(w, url);
  assert.equal(page.type, "lecture");
  assert.equal(page.title, "Key Concepts in Networking");
  assert.equal(page.course, "Networking-Fall/27 (All sections)");
  assert.equal(page.course_code, "networking-fall-27");
  assert.equal(page.section, "Week (1) : Introduction to Networking");
  assert.equal(page.videos.length, 1);
  assert.match(page.videos[0].url, /player\.vimeo\.com\/video\/1098115072/);
  assert.match(page.markdown, /\[Embedded video\]\(https:\/\/player\.vimeo\.com\/video\/1098115072/);
  assert.doesNotMatch(page.markdown, /Jump to/);
  assert.doesNotMatch(page.markdown, /Done: View/);
});

test("forum page: announcements", () => {
  const url = BASE + "/mod/forum/view.php?id=166850";
  const { w } = load(url, "forum.html");
  const page = extract(w, url);
  assert.equal(page.type, "forum");
  assert.equal(page.title, "Announcements");
  assert.match(page.markdown, /No announcements have been posted yet/);
});

test("grades page: grade table exported, user name not leaked", () => {
  const url = BASE + "/grade/report/user/index.php?id=8356";
  const { w } = load(url, "grades.html");
  const page = extract(w, url);
  assert.equal(page.type, "grades");
  assert.match(page.markdown, /Grade item/);
  assert.match(page.markdown, /Percentage/);
  assert.doesNotMatch(page.markdown, /\b2\d{7}\b/); // no HTU student number
  (process.env.HTU_SCRUB_NAMES || "").split(";").filter(Boolean).forEach((n) => assert.ok(!page.markdown.toLowerCase().includes(n.trim().toLowerCase()), "name leaked"));
});

test("cleanTitle fallbacks", () => {
  const { w } = load(BASE + "/my/", "course_home.html");
  assert.equal(w.CourseLens.cleanTitle("Networking-Fall/27 (All sections): Key Concepts in Networking | HTU eLearning", "lecture"), "Key Concepts in Networking");
  assert.equal(w.CourseLens.cleanTitle("User report | Grades | Networking-Fall/27 (All sections) | HTU eLearning", "grades"), "Grades");
  assert.equal(w.CourseLens.cleanTitle("Course: Networking-Fall/27 (All sections) | HTU eLearning", "course_home"), "Networking-Fall/27 (All sections)");
});

test("course codes drop only the trailing section label", () => {
  const { w } = load(BASE + "/my/", "course_home.html");
  assert.equal(w.CourseLens.courseCode("Networking-Fall/27 (All sections)"), "networking-fall-27");
  assert.equal(w.CourseLens.courseCode("Networking (Fall/27) (All sections)"), "networking-fall-27");
});

test("attachments and relative links are resolved against the page URL", () => {
  const url = BASE + "/mod/page/view.php?id=42";
  const { w, extract } = fromHtml(
    url,
    '<div id="region-main"><p><a href="/pluginfile.php/9/mod_resource/content/1/Brief.pdf">Brief</a></p><p><a href="../other/page.php?id=7">Next</a></p></div>'
  );
  const page = extract();
  assert.equal(page.type, "lecture");
  assert.equal(page.attachments.length, 1);
  assert.equal(page.attachments[0].url, BASE + "/pluginfile.php/9/mod_resource/content/1/Brief.pdf");
  assert.match(page.markdown, /https:\/\/elearning\.htu\.edu\.jo\/mod\/other\/page\.php\?id=7/);
});

test("assignment page: deadlines extracted from configured selectors", () => {
  const url = BASE + "/mod/assign/view.php?id=99";
  const { w, extract } = fromHtml(
    url,
    '<div id="region-main"><div data-region="activity-dates"><div>Due: 12 December 2026, 11:59 PM</div></div><p>Submit your report.</p></div>'
  );
  const page = extract();
  assert.equal(page.type, "assignment");
  assert.equal(page.deadlines.length, 1);
  assert.match(page.deadlines[0], /Due: 12 December 2026/);
});

test("strip removes Moodle chrome from content", () => {
  const url = BASE + "/mod/page/view.php?id=43";
  const { w, extract } = fromHtml(
    url,
    '<div id="region-main"><nav>SITE NAV</nav><div class="generalbox"><h3>Lesson</h3><p>Real content.</p></div><div class="activity-navigation">PREV NEXT</div></div>'
  );
  const page = extract();
  assert.match(page.markdown, /Real content\./);
  assert.doesNotMatch(page.markdown, /SITE NAV|PREV NEXT/);
});

test("course home: names are decoded and a picture label is named and flagged", () => {
  const url = BASE + "/course/view.php?id=7440";
  const html = `<div id="region-main"><div class="course-content"><div class="course-section">
    <h4>General</h4>
    <div class="activity-item" data-activityname="Text and media area"><div class="activityname"><a href="${BASE}/pluginfile.php/1/mod_label/intro/AI%20Policy.png">x</a></div></div>
    <div class="activity-item" data-activityname="Lab 1: Planning &amp;amp; Analysis"><div class="activityname"><a href="${BASE}/mod/assign/view.php?id=1">Lab</a></div></div>
  </div></div></div>`;
  const page = fromHtml(url, html).extract();
  assert.match(page.markdown, /- \[AI Policy\]\([^)]*AI%20Policy\.png\) _\(image: not readable here/);
  assert.match(page.markdown, /- \[Lab 1: Planning & Analysis\]/);
  assert.doesNotMatch(page.markdown, /&amp;/);
});
