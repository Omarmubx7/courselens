// Pictures and scanned PDF pages: which files go to the local OCR, and how the
// text shows up in the course file.
const test = require("node:test");
const assert = require("node:assert/strict");
const HTOcr = require("../extension/lib/ocr");
globalThis.HTOcr = HTOcr;
const { bundleMarkdown } = require("../extension/lib/bundle");

const HTU = "https://elearning.htu.edu.jo/pluginfile.php";
const POLICY = HTU + "/77/mod_label/intro/AI%20Policy.png";

const home = {
  type: "course_home", title: "App Dev", source_url: "https://elearning.htu.edu.jo/course/view.php?id=1",
  markdown: "## General\n\n- [AI Policy](" + POLICY + ") _(image: not readable here; ask the student what it says)_\n- [My upload](" + HTU + "/9/assignsubmission_file/submission_files/1/me.png)",
  videos: [], attachments: [], deadlines: [],
};
const slides = {
  type: "resource", title: "Lecture 3", source_url: HTU + "/5/mod_resource/content/1/L3.pdf",
  markdown: "PDF text (4/4 pages; almost no text on pages 2, 4, probably pictures you cannot see):\n\nIntro text here",
  videos: [], attachments: [], deadlines: [],
};
const scanned = {
  type: "resource", title: "Old brief", source_url: HTU + "/6/mod_resource/content/1/Brief.pdf",
  markdown: "> PDF text could not be extracted; open it on eLearning.", videos: [], attachments: [], deadlines: [],
};
const lab = {
  type: "assign", title: "Lab 1", source_url: "https://elearning.htu.edu.jo/mod/assign/view.php?id=3", markdown: "Do the lab.",
  files: [{ name: "Diagram.pdf", url: HTU + "/7/mod_assign/introattachment/0/Diagram.pdf", text: "PDF text (1/1 pages; almost no text on page 1, probably pictures you cannot see):\n\n." }],
  attachments: [{ name: "net.jpg", url: HTU + "/7/mod_assign/introattachment/0/net.jpg?forcedownload=1" }], videos: [], deadlines: [],
};

test("jobs: pictures, picture-only pages and unreadable PDFs; never the student's own files", () => {
  const jobs = HTOcr.collect([home, slides, scanned, lab]);
  const by = (name) => jobs.find((j) => j.name === name);
  assert.equal(by("AI Policy.png").kind, "image");
  assert.deepEqual(by("L3.pdf").pages, [2, 4]);
  assert.equal(by("Brief.pdf").pages, null);
  assert.deepEqual(by("Diagram.pdf").pages, [1]);
  assert.equal(by("net.jpg").url, HTU + "/7/mod_assign/introattachment/0/net.jpg");
  assert.equal(by("me.png"), undefined);
  assert.equal(jobs.length, 5);
  assert.equal(new Set(jobs.map((j) => j.id)).size, 5);
});

test("course file: OCR text added, 'not readable' notes corrected", () => {
  const jobs = HTOcr.collect([home, slides, scanned]);
  const id = (name) => jobs.find((j) => j.name === name).id;
  const ocr = {
    [id("AI Policy.png")]: { text: "Declare every AI tool you use.\nسياسة الذكاء الاصطناعي" },
    [id("L3.pdf")]: { text: "Page 2:\nOSI model diagram" },
    [id("Brief.pdf")]: { text: "" },
  };
  const md = bundleMarkdown({ courseId: "1", courseTitle: "App Dev", pages: [home, slides, scanned] }, { ocr });
  assert.match(md, /#### Text read from pictures/);
  assert.match(md, /\*\*AI Policy\.png\*\*\n\nDeclare every AI tool you use\.\nسياسة الذكاء الاصطناعي/);
  assert.match(md, /AI Policy _\(picture: its words are under "Text read from pictures" below\)_/);
  assert.doesNotMatch(md, /AI Policy _\(image: not readable/);
  assert.match(md, /\*\*L3\.pdf \(picture pages 2, 4\)\*\*\n\nPage 2:\nOSI model diagram/);
  assert.match(md, /almost no text on pages 2, 4, their words read below/);
  assert.match(md, /Lecture 3 _\(PDF, picture text\)_/);
  // Read but empty: nothing invented, the original note stays.
  assert.match(md, /PDF text could not be extracted/);
});

test("course file without OCR results is unchanged", () => {
  const md = bundleMarkdown({ courseId: "1", courseTitle: "App Dev", pages: [home, slides] }, {});
  assert.match(md, /image: not readable here/);
  assert.doesNotMatch(md, /Text read from pictures/);
});

test("garbled Arabic PDFs are queued for OCR and suppressed once OCR replaces them", () => {
  const brokenText = "أﻫ ًﻼ &'ﻢ ) * +اﻟﺠ ﺰءاﻟﺜﺎ3* +ﻣﻦ ﻣ ﺴﺎق ﺑﻨﺎءاﻟﻤﻬﺎرات اﻟﺮﻗﻤ@ﺔ واﻟﻌﻤ ﻞاﻟﺤ ﺮ ﻫ ﻞ ﺣﺎوﻟ ﺖ ﻣﻦ ﻗHﻞأن ﺗHﺤ ﺚ ﻋ ﻦ ﻣﺪ ى أﻫﻤ@ﺔاﻟﻮ P+اﻟﺬا3R + ) * +ﺑﻨﺎء";
  const badPdf = {
    type: "resource", title: "M2 Intro", source_url: HTU + "/11/mod_resource/content/1/M2_Intro.pdf",
    markdown: "PDF text (2/2 pages):\n\n" + brokenText,
    videos: [], attachments: [], deadlines: [],
  };
  const jobs = HTOcr.collect([badPdf]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].kind, "pdf");
  assert.equal(jobs[0].pages, null);

  // Without OCR: warns loudly instead of passing broken symbols silently.
  const warnMd = bundleMarkdown({ courseId: "1", courseTitle: "Elective", pages: [badPdf] }, {});
  assert.match(warnMd, /Data quality warning:.*garbled font encoding/);
  assert.match(warnMd, /Warning: garbled font encoding detected/);

  // With OCR: raw garbled symbols are replaced by the clean OCR output.
  const fixedMd = bundleMarkdown(
    { courseId: "1", courseTitle: "Elective", pages: [badPdf] },
    { ocr: { [jobs[0].id]: { text: "Page 1:\nأهلاً بكم في الجزء الثاني\n\nPage 2:\nنص" } } }
  );
  assert.doesNotMatch(fixedMd, /Data quality warning:/);
  assert.doesNotMatch(fixedMd, /اﻟﺠ ﺰءاﻟﺜﺎ3/);
  assert.match(fixedMd, /replaced by OCR below/);
  assert.match(fixedMd, /أهلاً بكم في الجزء الثاني/);
});
