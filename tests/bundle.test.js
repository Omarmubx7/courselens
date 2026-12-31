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
  const md = bundleMarkdown(crawl, { transcripts: { 5: { text: "Lecture words.", source: "whisper:small" } } });
  assert.match(md, /^source_url: https:\/\/e\/course\/view\.php\?id=1$/m);
  assert.match(md, /^pages: 1$/m);
  assert.doesNotMatch(md, /embeds video content|Embedded video|player\.vimeo\.com/);
  assert.match(md, /#### Transcript \(whisper:small\)\n\nLecture words\./);
  assert.match(md, /^1\. L _\(video transcript\)_$/m);
});

test("legacy vimeo-captions are flagged loudly in the bundle warning and section header", () => {
  const crawl = {
    courseId: "1",
    courseTitle: "Arabic Course",
    pages: [
      { type: "lecture", title: "L", source_url: "https://e/p", markdown: "", videos: [{ tag: "iframe", url: "https://player.vimeo.com/video/5" }], attachments: [], deadlines: [] },
    ],
  };
  const md = bundleMarkdown(crawl, { transcripts: { 5: { text: "I know salafiqom.", source: "vimeo-captions" } } });
  assert.match(md, /Data quality warning:.*Vimeo auto-captions/);
  assert.match(md, /unreliable Vimeo auto-captions/);
});

test("criteria table deduplicates identical briefs, rejects non-Pearson verbs, trims row bleed, and parses DD-Mon-YYYY dates", () => {
  const { criteriaTarget, commandVerb, parseCriteria } = require("../extension/lib/bundle");
  const briefText = "PDF text (1/1 pages):\n\nSubmission Date 02-Jan-2027 Learning Outcomes and Assessment Criteria Pass Merit Distinction LO1 Know Yourself P1 • Achievement of 80% Quizzes M1 Submitting in the final assignment: • Company Values D2 Submitting in the final assignment: • Revenue streams Final Assignment - -";
  const pages = [
    { type: "resource", title: "Assignment Brief", source_url: "https://e/brief.pdf", markdown: briefText },
    { type: "assignment", title: "Final Submission", source_url: "https://e/assign", markdown: "Upload here", files: [{ name: "Assignment Brief Form.pdf", url: "https://e/brief2.pdf", text: briefText }] },
  ];
  assert.equal(commandVerb("Submitting in the final assignment"), "");
  assert.equal(commandVerb("Critically evaluate the options"), "Critically evaluate");
  const crit = parseCriteria(pages[0]);
  assert.equal(crit.find((c) => c.label === "D2").text, "Submitting in the final assignment: • Revenue streams");
  assert.doesNotMatch(crit.find((c) => c.label === "D2").text, /Final Assignment/);
  const target = criteriaTarget(pages);
  assert.match(target, /### §1, §2 Assignment Brief/);
  assert.equal((target.match(/^### /gm) || []).length, 1);
  const md = bundleMarkdown({ courseId: "1", courseTitle: "Elective", pages });
  assert.match(md, /Main submission date.*02-Jan-2027/);
});

test("forum index tables and Moodle forum chrome are stripped from cleanMoodleNoise", () => {
  const { cleanMoodleNoise } = require("../extension/lib/bundle");
  const raw = [
    "Prompt: share your services",
    "Top of Form",
    "| Status | Discussion | Started by | Last post | Replies | Subscribe |",
    "| --- | --- | --- | --- | --- | --- |",
    "| | My services Locked | STUDENT ONE 21 Nov 2026 | STUDENT ONE 21 Nov 2026 | 0 | Subscribe to this discussion |",
    "###### Discussion: Real Post",
    "- ◄ Previous",
    "Display mode",
    "Helpful body&nbsp;text.",
    "Permalink Reply",
  ].join("\n");
  const clean = cleanMoodleNoise(raw);
  assert.match(clean, /Prompt: share your services/);
  assert.match(clean, /Helpful body text\./);
  assert.doesNotMatch(clean, /STUDENT ONE|Subscribe to this discussion|Display mode|Permalink Reply|Top of Form|&nbsp;|◄ Previous/);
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
  assert.match(md, /\| P1 \|  \| Set up the environment\./);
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

test("quiz attempt status is read from the page; a quiz with no readable status is never shown as '-'", () => {
  const quiz = (title, markdown) => ({ type: "quiz", title, source_url: "https://e/q", markdown, videos: [], attachments: [], deadlines: [] });
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [
    quiz("Quiz 3", "## Quiz attempt information\n\n| Attempt | State | Time started |\n| --- | --- | --- |\n| 1 | This attempt is submitted for grading | Monday, 20 October 2026, 10:00 AM |"),
    quiz("Quiz 11", "## Quiz\n\nSome intro text with no attempt table."),
  ] }, {});
  assert.match(md, /\| §1 Quiz 3 \| - \| This attempt is submitted for grading \|/);
  assert.match(md, /\| §2 Quiz 11 \| - \| not captured — verify in eLearning \|/);
});

test("the brief's submission date is found with common labels and date formats", () => {
  const brief = (extra) => ({ type: "assignment", title: "Final", source_url: "https://e/a", markdown: "P1: Explain routing protocols.\n\n" + extra, videos: [], attachments: [], deadlines: [] });
  const of = (extra) => {
    const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [brief(extra)] }, {});
    const m = /\*\*Main submission date \(from the brief\):\*\* ([^\n]+)/.exec(md);
    return m ? m[1].trim() : "";
  };
  assert.equal(of("Submission Date: 02-Jan-2027"), "02-Jan-2027");
  assert.equal(of("Due date: 2nd January 2027"), "2nd January 2027");
  assert.equal(of("Deadline: January 5, 2027"), "January 5, 2027");
  assert.equal(of("Closing date : 02/01/2027"), "02/01/2027");
});

test("a brief that says the course is not BTEC drops the Pearson pack and says so", () => {
  const { nonBtec } = require("../extension/lib/bundle");
  const pack = [
    "<!-- pack: htu-core v0.7.1 -->",
    "The course is a **Pearson BTEC-style** unit graded Pass (P) / Merit (M) / Distinction (D).",
    "You are the Examiner: a cold, ruthless Pearson assessor.",
    "",
    "<!-- pack: pearson-criteria v0.4.0 -->",
    "Pearson verb glossary: analyse, evaluate, ...",
    "",
    "## Student profile",
    "- Language: English",
  ].join("\n");
  const crawl = (briefMd) => ({ courseId: "1", courseTitle: "C", pages: [
    { type: "assignment", title: "Final", source_url: "https://e/a", markdown: briefMd, videos: [], attachments: [], deadlines: [] },
  ] });
  const notBtecCrawl = crawl("BTEC Unit ID: Not applicable\n\nP1: Explain the networking basics.");
  assert.ok(nonBtec(notBtecCrawl.pages));
  const md = bundleMarkdown(notBtecCrawl, { pack });
  assert.doesNotMatch(md, /pack: pearson-criteria|Pearson verb glossary/);
  assert.doesNotMatch(md, /Pearson BTEC-style/);
  assert.match(md, /not\*\* a Pearson BTEC unit/);
  assert.match(md, /Grading note/);
  assert.match(md, /cold, ruthless assessor\./);
  // A real BTEC unit keeps everything.
  const btecCrawl = crawl("BTEC Unit 5: Networks and Data Communications\n\nP1: Explain routing.");
  assert.ok(!nonBtec(btecCrawl.pages));
  const md2 = bundleMarkdown(btecCrawl, { pack });
  assert.match(md2, /pack: pearson-criteria/);
  assert.match(md2, /Pearson BTEC-style/);
});

test("the same brief captured twice with different marks merges into one criteria table", () => {
  const { criteriaTarget } = require("../extension/lib/bundle");
  const a = "Assessment criteria pass merit distinction. P1: Explain routing. M1: Analyse routing. D1: Evaluate routing.";
  const b = "PDF text (1/1 pages):\n\nAssessment criteria pass merit distinction. P1: **Explain routing.** M1: **Analyse routing.** D1: **Evaluate routing.**";
  const target = criteriaTarget([
    { type: "assignment", title: "Brief", source_url: "https://e/u1", markdown: a },
    { type: "resource", title: "Brief PDF", source_url: "https://e/u2", markdown: b },
  ]);
  assert.equal((target.match(/^### /gm) || []).length, 1, "one merged table");
  assert.match(target, /### §1, §2 Brief/);
});

test("a course with a forum page carries a sharing note about classmates' posts", () => {
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [
    { type: "forum", title: "F", source_url: "https://e/f", markdown: "Prompt text", videos: [], attachments: [], deadlines: [] },
  ] }, {});
  assert.match(md, /Sharing note:.*classmates' posts and names/);
  assert.doesNotMatch(md, /Data quality warning/);
});

test("quiz attempts table is read in both Moodle shapes, including glued FinishedSubmitted badges", () => {
  const { parseQuizAttempt } = require("../extension/lib/bundle");
  const pages = [
    {
      type: "quiz", title: "Quiz 1 - Digital Literacy", source_url: "https://e/q1",
      markdown: " **Closed:** Saturday, 21 November 2026, 11:59 PM\n\nAttempts allowed: 1\n\n##### Summary of your previous attempts\n\n| State | Review |\n| --- | --- |\n| FinishedSubmitted Friday, 20 November 2026, 8:16 PM | Not permitted |\n\nNo more attempts are allowed",
    },
    {
      type: "quiz", title: "Quiz 2", source_url: "https://e/q2",
      markdown: "##### Summary of your previous attempts\n\n| State | Grade / 4.00 | Review |\n| --- | --- | --- |\n| FinishedSubmitted Saturday, 21 November 2026, 6:39 PM | 3.00 | Review |\n\n##### Your final grade for this quiz is 3.00/4.00.",
    },
    {
      type: "quiz", title: "Quiz 3", source_url: "https://e/q3",
      markdown: "##### Summary of your previous attempts\n\n| Attempt | State | Marks / 12.00 | Grade / 10.00 | Review |\n| --- | --- | --- | --- | --- |\n| 1 | FinishedSubmitted Wednesday, 7 October 2026, 6:41 AM | 11.00 | 9.17 | Review |",
    },
    {
      type: "quiz", title: "Quiz 4", source_url: "https://e/q4",
      markdown: "##### Summary of your previous attempts\n\n| State | Review |\n| --- | --- |\n| In progress | Continue |",
    },
  ];
  assert.match(parseQuizAttempt(pages[0].markdown).state, /^Submitted \(Finished\) Friday, 20 November 2026/);
  assert.equal(parseQuizAttempt(pages[2].markdown).grade, "9.17");
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages }, {});
  const rows = md.split("\n").filter((l) => /^\| §\d /.test(l));
  assert.equal(rows.length, 4);
  assert.match(rows[0], /Saturday, 21 November 2026, 11:59 PM \| Submitted \(Finished\) Friday, 20 November 2026/);
  assert.match(rows[1], /Submitted \(Finished\) Saturday, 21 November 2026, 6:39 PM \| 3\.00\/4\.00/);
  assert.match(rows[2], /Submitted \(Finished\) Wednesday, 7 October 2026, 6:41 AM \| 9\.17/);
  assert.match(rows[3], /\| In progress \|/);
  assert.doesNotMatch(md, /not captured — verify in eLearning/);
});

test("a quiz with no readable status says verify in eLearning instead of a bare dash", () => {
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [
    { type: "quiz", title: "Quiz 9", source_url: "https://e/q9", markdown: "Grading method: Highest grade" },
  ] }, {});
  assert.match(md, /\| §1 Quiz 9 \| - \| not captured — verify in eLearning \| - \| - \|/);
});

test("brief dates with en dashes and 'due 2 January 2027' are surfaced, plus a signed Declaration Form check", () => {
  const brief = "Student Assessment Submission and Declaration Form. Each student must sign a declaration confirming the work is their own.\n\n" +
    "Assessment criteria Pass Merit Distinction. P1: Explain routing. M1: Analyse routing. D1: Evaluate routing.\n\n" +
    "Submission date: 2 – Jan – 2027\n\nThe final portfolio is due 2 January 2027.";
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [
    { type: "resource", title: "Final Submission", source_url: "https://e/f", markdown: brief },
  ] }, {});
  assert.match(md, /Main submission date \(from the brief\):.*2-Jan-2027/);
  assert.match(md, /Main submission date \(from the brief\):.*2 January 2027/);
  assert.match(md, /Hand-in check \(from the brief\):.*signed Declaration Form is required/);
});

test("a video resource is not called an unreadable file, and a failed video says why", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  require("../extension/lib/transcripts");
  const MP4 = "https://e/pluginfile.php/9/mod_resource/content/1/Lab.mp4";
  const crawl = { courseTitle: "C", courseId: "1", videoErrors: {}, pages: [
    { type: "resource", title: "Lab", source_url: MP4, markdown: "", videos: [{ url: MP4 }] },
    { type: "lecture", title: "L2", source_url: "https://e/l2", markdown: "Intro.", videos: [{ url: "https://player.vimeo.com/video/55" }] },
  ] };
  crawl.videoErrors["55"] = { title: "The video is private", fix: "Ask the lecturer." };
  const md = bundleMarkdown(crawl, {});
  assert.doesNotMatch(md, /Not readable here \(\.mp4\)/);
  assert.match(md, /no transcript yet\).*Reason: The video is private\./);
});

test("the course file says why videos are missing", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  require("../extension/lib/transcripts");
  require("../extension/lib/errors");
  const base = { courseTitle: "C", courseId: "1", pages: [{ type: "lecture", title: "L", source_url: "https://e/l", markdown: "x", videos: [{ url: "https://player.vimeo.com/video/55" }] }] };
  const why = (extra) => bundleMarkdown(Object.assign({}, base, extra), {});
  assert.match(why({ status: "transcribing", tr: { video: { got: 3, total: 9 } } }), /still being turned into text \(3 of 9 done\)/);
  assert.match(why({ status: "done", transcribeError: "Specified native messaging host not found." }), /The video reader is not installed/);
  assert.match(why({ status: "done", transcribeNote: "Stopped by you; re-crawl to finish the rest." }), /was stopped/);
});

test("command verbs cover the ones real briefs use", () => {
  const { commandVerb } = require("../extension/lib/bundle");
  for (const [t, v] of [["Conduct primary research.", "Conduct"], ["Summarise what an operating system is.", "Summarise"], ["Research the evolution.", "Research"], ["Document and analyse results.", "Document"], ["Recommend potential enhancements.", "Recommend"], ["Critically reflect on the network.", "Critically reflect"]]) assert.equal(commandVerb(t), v);
});

const GARBLED = "أﻫ ًﻼ &'ﻢ ) * +اﻟﺠ ﺰءاﻟﺜﺎ3* +ﻣﻦ ﻣ ﺴﺎق ﺑﻨﺎءاﻟﻤﻬﺎرات اﻟﺮﻗﻤ@ﺔ واﻟﻌﻤ ﻞاﻟﺤ ﺮ ﻫ ﻞ ﺣﺎوﻟ ﺖ ﻣﻦ ﻗHﻞأن ﺗHﺤ ﺚ ﻋ ﻦ ﻣﺪ ى أﻫﻤ@ﺔاﻟﻮ P+اﻟﺬا3R + ) * +ﺑﻨﺎء";

test("one garbled PDF page read by OCR does not throw away the clean pages", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  const ocrLib = require("../extension/lib/ocr");
  const page = { type: "resource", title: "Slides", source_url: "https://elearning.htu.edu.jo/pluginfile.php/1/mod_resource/content/1/a.pdf",
    markdown: "PDF text (2/2 pages; garbled text on page 2, needs OCR)\n\nA clean first page about routing tables.\n\n" + GARBLED };
  const ocr = {};
  ocrLib.jobsFor(page).forEach((j) => { ocr[j.id] = { text: "Words read from the picture of page two." }; });
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [page] }, { ocr });
  assert.match(md, /A clean first page about routing tables\./);
  assert.match(md, /Words read from the picture of page two\./);
  assert.ok(!md.includes("اﻟﺮﻗﻤ@ﺔ"), "the broken page is left out");
});

test("a quiz result is kept when the table ends with a row that has no state", () => {
  const { parseQuizAttempt } = require("../extension/lib/bundle");
  const md = "| Attempt | State | Grade / 4.00 | Review |\n| --- | --- | --- | --- |\n| 1 | Finished | 3.00 | Review |\n| 2 | Never opened | - | |";
  assert.deepEqual(parseQuizAttempt(md), { done: true, state: "Finished", grade: "3.00" });
});

test("only a labelled deadline is reported, not any 'Date:' on the brief", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [{ type: "resource", title: "Assignment Brief", source_url: "https://e/b",
    markdown: "Assignment Brief\n\nSubmission Date: 10/01/2027\n\nInternal Verifier signature. Date: 20/09/2026" }] }, {});
  assert.match(md, /Main submission date \(from the brief\):\*\* 10\/01\/2027\n/);
});

test("a video file the reader cannot handle is still reported, not silently dropped", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  require("../extension/lib/transcripts");
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [{ type: "resource", title: "Old clip", markdown: "",
    source_url: "https://e/pluginfile.php/1/clip.3gp", videos: [{ tag: "video", url: "https://e/pluginfile.php/1/clip.3gp" }] }] }, {});
  assert.match(md, /_Not readable here \(\.3gp\)/);
});

test("review: a BTEC mention, a waived form and an unread page are not taken at face value", () => {
  const B = globalThis.HTBundle || require("../extension/lib/bundle.js");
  const brief = (md) => [{ type: "resource", title: "Assignment brief", markdown: "# Assignment Brief\n\n" + md }];
  assert.equal(B.nonBtec(brief("P1 Compare BTEC and non-BTEC qualifications.")), false);
  assert.equal(B.nonBtec(brief("| **BTEC Unit ID** | Not applicable |")), true);
  assert.equal(B.nonBtec(brief("This unit is not a Pearson BTEC unit.")), true);
  assert.equal(B.declarationNote(brief("A signed Declaration Form is not required for this assignment.")), "");
  assert.match(B.declarationNote(brief("Sign the Declaration Form and upload it.")), /Declaration Form is required/);
  assert.match(B.declarationNote(brief("Do not submit without a signed Declaration Form.")), /is required/);
  assert.match(B.declarationNote(brief("Submissions with no signed Declaration Form will not be marked.")), /is required/);
  for (const t of ["This is not a BTEC unit.", "The course is non-BTEC.", "Course type: Non-BTEC"]) assert.equal(B.nonBtec(brief(t)), true, t);
});

test("review: heading words inside a criterion, a waived signature and unknown OCR coverage", () => {
  const B = require("../extension/lib/bundle");
  const brief = (md) => [{ type: "resource", title: "Assignment brief", markdown: "# Assignment Brief\n\nLearning Outcomes and Assessment Criteria\n\n" + md }];
  for (const t of ["Describe the Final Assignment: its deliverables in detail.", "Explain the Final Assignment"]) {
    assert.equal(B.parseCriteria(brief("P1 " + t + "\n\nM1 Compare the two options in detail.")[0])[0].text, t);
  }
  for (const t of ["Students are not required to sign the Declaration Form.", "You do not have to sign the Declaration Form.", "The Declaration Form does not need to be signed."]) {
    assert.equal(B.declarationNote(brief(t)), "", t);
  }
});

test("review: a broken page OCR did not read stays, with its warning", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  const ocrLib = require("../extension/lib/ocr");
  const page = { type: "resource", title: "Slides", source_url: "https://elearning.htu.edu.jo/pluginfile.php/1/mod_resource/content/1/b.pdf",
    markdown: "PDF text (3/3 pages; garbled text on pages 2, 3, needs OCR):\n\nA clean first page.\n\nKEPT-TWO\n\n" + GARBLED + " KEPT-THREE" };
  const ocr = {};
  ocrLib.jobsFor(page).forEach((j) => { ocr[j.id] = { text: "Page 2:\nWords of page two." }; });
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [page] }, { ocr });
  assert.match(md, /page 3 of this PDF is garbled/);
  assert.match(md, /KEPT-THREE/);
  assert.match(md, /Data quality warning:/);
});

test("review: with no page list, OCR of only some pages keeps the text and the warning", () => {
  const { bundleMarkdown } = require("../extension/lib/bundle");
  const ocrLib = require("../extension/lib/ocr");
  const page = { type: "resource", title: "Slides", source_url: "https://elearning.htu.edu.jo/pluginfile.php/1/mod_resource/content/1/c.pdf",
    markdown: "PDF text (2/2 pages):\n\n" + GARBLED };
  const ocr = {};
  ocrLib.jobsFor(page).forEach((j) => { ocr[j.id] = { text: "Page 1:\nWords of the picture page." }; });
  const md = bundleMarkdown({ courseId: "1", courseTitle: "C", pages: [page] }, { ocr });
  assert.ok(md.includes(GARBLED.slice(0, 12)));
  assert.match(md, /Data quality warning:/);
});

test("review: an optional form is not an obligation, and a criterion may end with Final Assignment", () => {
  const B = require("../extension/lib/bundle");
  const brief = (md) => [{ type: "resource", title: "Assignment brief", markdown: "# Assignment Brief\n\nLearning Outcomes and Assessment Criteria\n\n" + md }];
  for (const t of ["Students are allowed to sign the Declaration Form.", "Students are permitted to submit a signed Declaration Form.", "Students may sign the Declaration Form.", "A signed Declaration Form is optional."]) assert.equal(B.declarationNote(brief(t)), "", t);
  assert.match(B.declarationNote(brief("Your work will be rejected. It may be late without one. The Declaration Form requires your signature.")), /is required/);
  const t = "Explain how to complete Final Assignment";
  assert.equal(B.parseCriteria(brief("P1 " + t + "\n\nM1 Compare the two options in detail.")[0])[0].text, t);
});

test("review: mandatory wording survives delivery options and headings; bold date labels and Drive permission", () => {
  const B = require("../extension/lib/bundle");
  const E = require("../extension/lib/errors");
  const brief = (md) => [{ type: "resource", title: "Assignment brief", markdown: "# Assignment Brief\n\nLearning Outcomes and Assessment Criteria\n\n" + md }];
  for (const t of ["Students must sign the Declaration Form; they may submit it electronically.", "Students must sign the Declaration Form and may submit it online.", "# Declaration Form\n\nYou must sign and upload it with your work."])
    assert.match(B.declarationNote(brief(t)), /is required/, t);
  const md = B.bundleMarkdown({ courseId: "1", courseTitle: "C", pages: brief("**Submission Date:** 02-Jan-2027") });
  assert.match(md, /Main submission date \(from the brief\):\*\* 02-Jan-2027/);
  assert.equal(E.explain("The video is private. If it is private, press 'Allow Google Drive' in the popup, then read the course again.").title, "Google Drive needs your permission");
});

test("review: a form named before a semicolon still carries to the instruction after it", () => {
  const B = require("../extension/lib/bundle");
  const brief = (md) => [{ type: "resource", title: "Assignment brief", markdown: "# Assignment Brief\n\n" + md }];
  assert.match(B.declarationNote(brief("The Declaration Form is attached; you must sign and upload it with your work.")), /is required/);
  assert.equal(B.declarationNote(brief("The Declaration Form is attached; you may sign it if you wish.")), "");
  assert.equal(B.declarationNote(brief("The Declaration Form is on eLearning. Signed timesheets must be uploaded.")), "");
});
