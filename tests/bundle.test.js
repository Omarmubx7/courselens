const test = require("node:test");
const assert = require("node:assert/strict");
const { bundleMarkdown, courseVideoList, bundleStats, courseCode, assignmentChecklist, cleanPdfText } = require("../extension/lib/bundle");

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
  assert.match(md, /^course_code: networking-fall-27$/m);
  assert.match(md, /captured_at: 2026-12-05T11:00:00.000Z/);
  assert.match(md, /pages: 2/);
  assert.match(md, /## Contents/);
  assert.match(md, /^1\. Key Concepts in Networking$/m, "contents lists titles only");
  assert.match(md, /## 1\. Key Concepts in Networking/);
  assert.match(md, /_lecture · Week \(1\) : Introduction to Networking_/);
  assert.match(md, /## 2\. Assignment Brief/);
  assert.match(md, /Intro text\./);
  assert.match(md, /- Video \(no transcript yet\): its words are not in this file\./);
  assert.match(md, /\*\*Deadline:\*\* Due: 12 December 2026, 11:59 PM/);
  assert.doesNotMatch(md, /Captured:/, "per-page timestamps dropped");
  assert.doesNotMatch(md, /File: \[Brief\.pdf\]/, "a resource is not listed again as its own attachment");
});

test("bundle drops repeated links, empty course home and video placeholders", () => {
  const crawl = {
    courseId: "1",
    courseTitle: "C",
    pages: [
      { type: "course_home", title: "C", source_url: "https://e/course/view.php?id=1", markdown: "", videos: [], attachments: [], deadlines: [] },
      { type: "lecture", title: "L", source_url: "https://e/p", markdown: "> This page embeds video content. See the Videos section below.\n\n[Embedded video](https://player.vimeo.com/video/5)", videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/5" }], attachments: [], deadlines: [] },
    ],
  };
  const md = bundleMarkdown(crawl, { transcripts: { 5: { text: "Lecture words.", source: "vimeo-captions" } } });
  assert.match(md, /^source_url: https:\/\/e\/course\/view\.php\?id=1$/m);
  assert.match(md, /^pages: 1$/m);
  assert.doesNotMatch(md, /embeds video content|Embedded video|player\.vimeo\.com/);
  assert.match(md, /#### Transcript \(vimeo-captions\)\n\nLecture words\./);
  assert.match(md, /^1\. L _\(video transcript\)_$/m);
});

test("PDF text loses repeated page headers, duplicate pages and spaced hyphens", () => {
  const text = "PDF text (3/3 pages):\n\nSCH - 01 - 04, Rev.1.0 Week one data - driven topics.\n\nSCH - 01 - 04, Rev.1.0 Week two.\n\nSCH - 01 - 04, Rev.1.0 Week two.";
  assert.equal(cleanPdfText(text), "PDF text (3/3 pages):\n\nWeek one data-driven topics.\n\nWeek two.");
  const booklet = "PDF text (3/3 pages):\n\nEffective design © Pearson 2024 319 Analyse things.\n\nEffective design © Pearson 2024 320 Design things.\n\nEffective design © Pearson 2024 321 Report things.";
  assert.match(cleanPdfText(booklet), /\n\nAnalyse things\.\n\nDesign things\.\n\nReport things\.$/);
});

test("criteria table inside a PDF brief becomes a checklist", () => {
  const page = {
    type: "resource",
    title: "Brief",
    markdown: "PDF text (1/1 pages):\n\nLearning Outcomes and Assessment Criteria Learning Outcome Pass Merit Distinction LO1 Discuss data. P1 Discuss how data supports processes P2 Discuss how data is generated M1 Assess the value of data D1 Evaluate the wider implications LO2 Discuss implications. P3 Discuss the social legal and ethical implications SCH-01-03, Rev.1.0",
  };
  const cl = assignmentChecklist(page);
  assert.match(cl, /- \[ \] \*\*P1\*\*: Discuss how data supports processes\n/);
  assert.match(cl, /- \[ \] \*\*P2\*\*: Discuss how data is generated\n/);
  assert.match(cl, /- \[ \] \*\*P3\*\*: Discuss the social legal and ethical implications\n/);
  assert.match(cl, /- \[ \] \*\*D1\*\*: Evaluate the wider implications\n/);
});

test("the pack's verb table is replaced when the course has its own glossary", () => {
  const pack = "## Pearson\n### Official command verbs\n| Verb | x |\n| Analyse | y |\n\n### Depth heuristic\nrule";
  const crawl = { courseId: "1", pages: [{ type: "resource", title: "BTEC Verbs", source_url: "u", markdown: "Appendix 1: Glossary of terms used for internally assessed units ..." }] };
  const md = bundleMarkdown(crawl, { pack });
  assert.doesNotMatch(md, /\| Analyse \| y \|/);
  assert.match(md, /verb glossary is §1 below/);
  assert.match(md, /### Depth heuristic/);
});

test("page headings sit below the section level and unreadable files are flagged", () => {
  const crawl = { courseId: "1", pages: [
    { type: "quiz", title: "Quiz", source_url: "https://e/q", markdown: "## Course Quiz\n\n### Summary\n\n```\n# not a heading\n```" },
    { type: "resource", title: "AI policy", source_url: "https://e/pluginfile.php/1/BPS%20-%20AI%20usage%20policy.docx", markdown: "" },
  ] };
  const md = bundleMarkdown(crawl, {});
  assert.match(md, /^#### Course Quiz$/m);
  assert.match(md, /^##### Summary$/m);
  assert.match(md, /^# not a heading$/m, "code blocks untouched");
  assert.doesNotMatch(md, /^## Course Quiz/m);
  assert.match(md, /^2\. AI policy _\(not readable: \.docx\)_$/m);
  assert.match(md, /Not readable here \(\.docx\)\. Ask the student to paste/);
});

test("course codes match the pack key used by page extraction", () => {
  assert.equal(courseCode("Networking-Fall/27 (All sections)"), "networking-fall-27");
  assert.equal(courseCode("Networking (Fall/27) (All sections)"), "networking-fall-27");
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
  assert.match(md, /#### Transcript \(whisper:small\)/);
  assert.match(md, /We start with the OSI model\./);
  assert.doesNotMatch(md, /player\.vimeo\.com/, "a transcribed video does not repeat its link");
  assert.ok(md.indexOf("We start with the OSI model.") < md.indexOf("## 2. Assignment Brief"));
});

test("a video without a transcript section falls back to the link only", () => {
  const md = bundleMarkdown(CRAWL, { transcripts: {} });
  assert.doesNotMatch(md, /#### Transcript/);
  assert.doesNotMatch(md, /^transcripts:/m);
  assert.match(md, /- Video \(no transcript yet\): its words are not in this file\./);
});

test("assignment checklist extracts P/M/D criteria into checkboxes", () => {
  const page = {
    type: "assignment",
    title: "Unit 2 Assignment",
    markdown: "P1: Describe the network architecture.\nP2: Identify the OSI layers.\nM1: Critically analyse the design choices.\nD1: Evaluate and justify improvements.",
    videos: [], attachments: [], deadlines: [],
  };
  const cl = assignmentChecklist(page);
  assert.match(cl, /### Pass\/Merit\/Distinction Checklist/);
  assert.match(cl, /- \[ \] \*\*P1\*\*: Describe the network architecture\./);
  assert.match(cl, /- \[ \] \*\*M1\*\*: Critically analyse/);
  assert.match(cl, /- \[ \] \*\*D1\*\*: Evaluate and justify/);
});

test("assignment checklist returns empty string for non-assignment pages", () => {
  assert.equal(assignmentChecklist({ type: "lecture", markdown: "Some content" }), "");
  assert.equal(assignmentChecklist({ type: "assignment", markdown: "No criteria here" }), "");
});

test("assignment checklist is embedded in the bundle for assignment pages", () => {
  const crawl = {
    courseId: "1",
    pages: [{
      type: "assignment",
      title: "Brief",
      source_url: "https://elearning.htu.edu.jo/mod/assign/view.php?id=1",
      captured_at: "2026-12-06T00:00:00.000Z",
      markdown: "P1: Set up the environment.\nM1: Justify your approach.\nD1: Critically evaluate the results.",
      videos: [], attachments: [], deadlines: [],
    }],
  };
  const md = bundleMarkdown(crawl, {});
  // One copy only: the criteria table at the top, not a second checklist below.
  assert.match(md, /\| P1 \| Set \| Set up the environment\./);
  assert.match(md, /\| D1 \| Critically evaluate \|/);
  assert.doesNotMatch(md, /### Pass\/Merit\/Distinction Checklist/);
});

test("criteria target: every criterion from every brief, with its verb, above Contents", () => {
  const { criteriaTarget, commandVerb } = require("../extension/lib/bundle");
  const brief = { type: "resource", title: "Assignment Brief 1", markdown: "PDF text (1/1 pages)\nAssessment criteria Pass Merit Distinction LO1 P1 Describe the types of networks. P2 Explain protocols. M1 Compare topologies in depth. D1 Critically evaluate the design. LO2" };
  const t = criteriaTarget([{ type: "page", title: "Week 1", markdown: "hi" }, brief]);
  assert.match(t, /## Criteria target/);
  assert.match(t, /### §2 Assignment Brief 1 — 2 P · 1 M · 1 D/);
  assert.match(t, /\| D1 \| Critically evaluate \| Critically evaluate the design\. \| not started \|/);
  assert.equal(commandVerb("explain protocols"), "Explain");
  assert.equal(criteriaTarget([{ type: "page", title: "x", markdown: "no brief" }]), "");
  const md = bundleMarkdown({ courseId: 1, courseTitle: "Net", pages: [brief] });
  assert.ok(md.indexOf("## Criteria target") < md.indexOf("## Contents"));
});

test("assignment pages: Moodle UI noise removed, facts kept (grade, feedback, similarity, file names)", () => {
  const { pageSection } = require("../extension/lib/bundle");
  const T = "https://elearning.htu.edu.jo";
  const md = [
    "##### Submission status",
    "",
    "| Submission status | Submitted for grading |",
    "| --- | --- |",
    "| File submissions | - ![Student.pptx](" + T + "/theme/image.php/lambda/core/1/f/powerpoint) [Student.pptx](" + T + "/pluginfile.php/1/assignsubmission_file/submission_files/9/Student.pptx?forcedownload=1) ![Turnitin ID: 3100472808](" + T + "/theme/image.php/lambda/plagiarism_turnitin/1/turnitin-icon)Turnitin ID: 3100472808 59% 26 November 2026, 1:56 PM |",
    "| Submission comments | ___picture______name___ - ___time___ ___content___ [Show comments](" + T + "/mod/assign/view.php?id=1&useridlistid=abc&action) Comments (0) - Save comment \| Cancel |",
    "",
    "##### Feedback",
    "",
    "| Grade | 9.00 / 10.00 |",
    "| --- | --- |",
    "| Graded by | [ST](" + T + "/user/view.php?id=49412&course=7440)Teacher Name |",
    "| Feedback comments | ![View full](" + T + "/theme/image.php/lambda/core/1/t/switch_plus) Areas for improvement: Functional Requirements: Only five are provided. Add ... ![View summary](" + T + "/theme/image.php/lambda/core/1/t/switch_minus) Areas for improvement: Functional Requirements: Only five are provided. Add requirements for cancellation. |",
    "",
    " **Opened:** Tuesday, 25 November 2026, 12:00 AM",
    " **Due:** Saturday, 28 November 2026, 11:59 PM",
  ].join("\n");
  const s = pageSection({
    type: "assignment", title: "Assignment Submission - Part 1", markdown: md,
    deadlines: ["Done: View Done: Make a submission Opened: Tuesday, 25 November 2026, 12:00 AM Due: Saturday, 28 November 2026, 11:59 PM"],
    attachments: [
      { name: "Student.pptx", url: T + "/pluginfile.php/1/assignsubmission_file/submission_files/9/Student.pptx?forcedownload=1" },
      { name: "AI%20Policy.png", url: T + "/pluginfile.php/2/mod_label/intro/AI%20Policy.png" },
    ],
  }, 8, {});
  assert.doesNotMatch(s, /theme\/image\.php|useridlistid|___picture|user\/view\.php|Turnitin ID|assignsubmission_file/);
  assert.match(s, /Turnitin similarity: 59%/);
  assert.match(s, /\| File submissions \| - Student\.pptx/);
  assert.match(s, /Graded by \| Teacher Name/);
  assert.match(s, /\| Feedback comments \| Areas for improvement: Functional Requirements: Only five are provided\. Add requirements for cancellation\. \|/);
  assert.doesNotMatch(s, /\*\*Deadline:\*\*/); // same dates already on the page
  assert.match(s, /- File: AI Policy\.png _\(image: not readable here/);
});

test("Turnitin's own error messages are dropped from submission tables", () => {
  const { cleanMoodleNoise } = require("../extension/lib/bundle.js");
  const md = "| File submissions | - Slides.pptx This file has not been submitted to Turnitin because there is a problem editing the module settings in Turnitin which is preventing submissions, please consult your API logs for further information 26 November 2026, 1:56 PM - Report.docx Turnitin ID: 123 59% 26 November 2026, 1:56 PM |\n" +
    "| File submissions | - design.docx Turnitin has returned an error with your submission: Your submission must contain 20 words or more. 29 October 2026, 9:36 AM |";
  const out = cleanMoodleNoise(md);
  assert.doesNotMatch(out, /API logs|20 words|has not been submitted/);
  assert.match(out, /Slides\.pptx 26 November 2026, 1:56 PM/);
  assert.match(out, /Report\.docx Turnitin similarity: 59%/);
  assert.match(out, /design\.docx 29 October 2026/);
});

test("links are replaced by their words; code is left alone", () => {
  const { stripLinks } = require("../extension/lib/bundle.js");
  const md = "See [the brief](https://elearning.htu.edu.jo/mod/resource/view.php?id=1) and [Review](https://elearning.htu.edu.jo/q?a=(1)).\n" +
    "Click [https://www.youtube.com/watch?v=abc](https://www.youtube.com/watch?v=abc) to open. ![diagram](https://elearning.htu.edu.jo/x.png)\n" +
    "Login: https://elearning.htu.edu.jo/login/index.php.\n```\ncurl http://192.168.1.1/[a](b)\n```";
  assert.equal(stripLinks(md), "See the brief and Review.\nClick (a page on youtube.com, not included) to open. (picture: diagram)\nLogin: \n```\ncurl http://192.168.1.1/[a](b)\n```");
});

test("a course file has no links below the front-matter", () => {
  const md = bundleMarkdown(CRAWL, {});
  const body = md.slice(md.indexOf("\n---\n", 4) + 5);
  assert.doesNotMatch(body, /\]\(https?:|https:\/\/elearning|player\.vimeo/);
});

test("Where you stand: keeps long tutor feedback and shows Turnitin similarity", () => {
  const { bundleMarkdown: build } = require("../extension/lib/bundle");
  const feedback = "Add requirements for cancellation and rescheduling. ".repeat(8).trim();
  const md = "| Submission status | Submitted for grading |\n| File submissions | a.docx Turnitin ID: 123 59% |\n| Feedback comments | " + feedback + " |";
  const out = build({ courseId: "1", courseTitle: "C", pages: [{ type: "assignment", title: "Lab", source_url: "u", markdown: md }] }, {});
  const row = out.split("\n").find((l) => l.startsWith("| §1 Lab"));
  assert.ok(row.includes(feedback), row);
  assert.match(row, /Submitted for grading \(Turnitin similarity 59%\)/);
});

test("captured_at is when the course was read, and late work is marked", () => {
  const md = bundleMarkdown({ courseId: "1", courseTitle: "CRP", pages: [
    { type: "assignment", title: "Task 4", captured_at: "2026-11-30T10:00:00.000Z", markdown: "| Submission status | Submitted for grading |\n| Time remaining | Assignment was submitted 13 hours 42 mins late |" },
    { type: "assignment", title: "Task 5", captured_at: "2026-11-30T10:00:02.000Z", markdown: "| Submission status | No submissions have been made yet |\n| Time remaining | Assignment is overdue by: 2 days |" },
    { type: "course_home", title: "CRP", captured_at: "2026-11-30T09:59:00.000Z", markdown: "- Onion Model.mp4", videos: [{ url: "https://elearning.htu.edu.jo/pluginfile.php/1/Onion%20Model.mp4" }] },
  ] });
  assert.match(md, /^captured_at: 2026-11-30T10:00:02\.000Z$/m);
  assert.match(md, /Submitted for grading \(LATE by 13 hours 42 mins\)/);
  assert.match(md, /No submissions have been made yet \(OVERDUE\)/);
  assert.match(md, /- Video Onion Model\.mp4 \(no transcript yet\)/);
});

test("a course-page video file gets its own section, next to its week", () => {
  const url = "https://elearning.htu.edu.jo/pluginfile.php/1/Onion%20Model.mp4";
  const id = require("../extension/lib/transcripts").idFromUrl(url);
  const home = "#### Chapter 4\n\n- Chapter 4 -  Research Onion\n- Onion Model.mp4\n- Task 3\n\n#### Chapter 5\n\n- Slides";
  const md = bundleMarkdown({ courseId: "1", courseTitle: "CRP", pages: [
    { type: "course_home", title: "CRP", markdown: home, videos: [{ url }] },
    { type: "resource", title: "Chapter 4 -  Research Onion", markdown: "Layers." },
    { type: "assignment", title: "Task 3", section: "Chapter 4", markdown: "Do it." },
  ] }, { transcripts: { [id]: { text: "Peel the onion.", source: "whisper:small" } } });
  assert.match(md, /^3\. Video: Onion Model\.mp4 _\(video transcript\)_$/m);
  assert.match(md, /## 3\. Video: Onion Model\.mp4\n\n_video · Chapter 4_\n\n#### Transcript \(whisper:small\)\n\nPeel the onion\./);
  assert.match(md, /^pages: 3$/m);
  assert.match(md, /^transcripts: 1$/m);
});

test("the course address comes from the captured pages when the crawl has none", () => {
  const { homeUrl } = require("../extension/lib/bundle");
  const at = "https://elearning.zu.edu.jo/course/view.php?id=2";
  assert.equal(homeUrl({ pages: [{ source_url: "https://elearning.zu.edu.jo/x" }, { type: "course_home", source_url: at }] }), at);
  assert.equal(homeUrl({ pages: [{ source_url: at }] }), at);
  assert.equal(homeUrl(undefined), "");
});
