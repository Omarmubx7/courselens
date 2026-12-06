const test = require("node:test");
const assert = require("node:assert/strict");
const { load, makeDom } = require("./helpers");

const SIS_URL = "https://sis.htu.edu.jo/Classes.aspx";
const SIS = require("../extension/content/sis.js");

function parse(path) {
  const { w } = load(SIS_URL, path, ["extension/content/sis.js"]);
  const doc = w.document;
  return {
    filters: SIS.parseFilters(doc),
    results: SIS.parseResults(doc),
    md: SIS.toMarkdown(SIS.parseFilters(doc), SIS.parseResults(doc), "2026-12-05T00:00:00.000Z"),
  };
}

test("search page: filters read, zero rows, helpful markdown", () => {
  const { filters, results, md } = parse("sis_course_search.html");
  assert.equal(filters.college, "Please select the school");
  assert.equal(filters.year, "2026");
  assert.equal(filters.semester, "First");
  assert.deepEqual(results.rows, []);
  assert.match(md, /No results on the page yet/);
  assert.match(md, /Year 2026/);
});

test("results page: both sections are parsed with all columns", () => {
  const { filters, results } = parse("sis_course_results.html");
  assert.equal(filters.courseNo, "40201362");
  assert.equal(results.rows.length, 2);
  assert.equal(results.declared, 2);
  const [s1, s2] = results.rows;
  assert.equal(s1["Course Number"], "40201362");
  assert.equal(s1["Section Number"], "1");
  assert.match(s1["Course Name"], /Games Engine/);
  assert.match(s1["Instructor Name"], /Dania/);
  assert.match(s1["Prerequisite Course"], /40201100/);
  assert.equal(s2["Section Number"], "2");
});

test("results markdown is a clean table with both sections", () => {
  const { md } = parse("sis_course_results.html");
  assert.match(md, /\| Course \| Sec \|/);
  assert.match(md, /\| 40201362 \| 1 \|/);
  assert.match(md, /\| 40201362 \| 2 \|/);
  assert.match(md, /Records: 2/);
  assert.match(md, /Filters: .*Year 2026/);
  assert.match(md, /course #40201362/);
  assert.doesNotMatch(md, /<\/?(table|tr|td|th|div|span)/i);
});

test("course export button is injected into the page and copies markdown", async () => {
  const { w } = load(SIS_URL, "sis_course_results.html", ["extension/content/sis.js"]);
  const btn = w.document.getElementById("htu-sis-copy");
  assert.ok(btn, "copy button injected");
  let copied = "";
  Object.defineProperty(w.navigator, "clipboard", {
    value: { writeText: async (t) => { copied = t; } },
    configurable: true,
  });
  btn.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.match(copied, /# SIS course list/);
  assert.equal((copied.match(/40201362/g) || []).length >= 2, true);
});

test("any other SIS page is copied as text + tables, chrome and secrets dropped", () => {
  const html = `<html><head><title>Study Plan</title></head><body>
    <nav>Home | Logout</nav>
    <form><h2>My Study Plan</h2>
      <span>Student</span> <input type="text" readonly value="Test Student">
      <select><option>2025</option><option selected>2026</option></select>
      <input type="hidden" name="__VIEWSTATE" value="SECRETSTATE">
      <table><tr><th>Course</th><th>Hours</th></tr><tr><td>Business Process Support</td><td>3</td></tr></table>
      <div style="display:none">hidden menu</div>
    </form></body></html>`;
  const { w } = makeDom("https://sis.htu.edu.jo/StudyPlan.aspx?x=1", html, ["extension/content/sis.js"]);
  const r = w.HTUSIS.pageMarkdown(w.document, "2026-12-06T00:00:00.000Z");
  assert.match(r.md, /^<!-- SIS page \/StudyPlan\.aspx · captured/);
  assert.match(r.md, /# SIS: My Study Plan/);
  assert.match(r.md, /Test Student/);
  assert.match(r.md, /2026/);
  assert.match(r.md, /\| Business Process Support \| 3 \|/);
  assert.doesNotMatch(r.md, /SECRETSTATE|Logout|hidden menu|x=1/);
  assert.equal(w.document.getElementById("htu-sis-copy").textContent, "Copy page for AI");
});

test("SIS login page: no button, asks to sign in", () => {
  const { w } = makeDom("https://sis.htu.edu.jo/", "<form><input type=text><input type=password></form>", ["extension/content/sis.js"]);
  assert.equal(w.document.getElementById("htu-sis-copy"), null);
  assert.match(w.HTUSIS.pageMarkdown(w.document).error, /Sign in/);
});

test("course numbers are pulled from any pasted text, deduped and capped", () => {
  const SISmod = require("../extension/content/sis.js");
  assert.deepEqual(SISmod.parseCourseNumbers("40201362, 40201100\n40201362 ; abc 123"), ["40201362", "40201100"]);
  const many = Array.from({ length: 60 }, (_, i) => String(40200000 + i)).join(" ");
  assert.equal(SISmod.parseCourseNumbers(many).length, 40);
});

test("course search page shows the 'Search many courses' panel toggle", () => {
  const { w } = load(SIS_URL, "sis_course_search.html", ["extension/content/sis.js"]);
  assert.ok(w.document.getElementById("htu-sis-batch-toggle"));
  assert.ok(w.document.getElementById("htu-sis-batch"));
});

test("a signed-in page with a hidden change-password field still gets the buttons", () => {
  const html = "<div class='main-sidebar'>menu</div><form><input type=password style='display:none'><h2>Schedule</h2><table><tr><th>Day</th></tr><tr><td>Sun</td></tr></table></form>";
  const { w } = makeDom("https://sis.htu.edu.jo/schedule.aspx", html, ["extension/content/sis.js"]);
  assert.ok(w.document.getElementById("htu-sis-copy"));
  assert.ok(!w.HTUSIS.pageMarkdown(w.document).error);
});

test("results without data-label cells are read by their column headers", () => {
  const html = "<table id='t1'><thead><tr><th>#</th><th>Course Number</th><th>Section Number</th><th>Course Name</th><th>Time / Classroom</th></tr></thead>" +
    "<tbody><tr><td>1</td><td>40201360</td><td>1</td><td>Application Development</td><td>08,30 - 10,00 ح ر / W-B07</td></tr></tbody></table>";
  const { w } = makeDom(SIS_URL, html, ["extension/content/sis.js"]);
  const rows = w.HTUSIS.parseResults(w.document).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0]["Course Number"], "40201360");
  assert.equal(rows[0]["Time / Classroom"], "08,30 - 10,00 ح ر / W-B07");
});

test("live course list capture (Application Development): all 5 sections with Arabic day codes", () => {
  const { w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]);
  const { rows, declared } = w.HTUSIS.parseResults(w.document);
  assert.equal(rows.length, 5);
  assert.equal(declared, 5);
  assert.equal(rows[0]["Course Number"], "40201360");
  assert.match(rows[0]["Course Name"], /Application Development/);
  assert.match(rows[0]["Time / Classroom"], /08,30 - 10,00 ح ر/);
  assert.match(rows[4]["Instructor Name"], /Rawaah Qoraan/);
  const f = w.HTUSIS.parseFilters(w.document);
  assert.equal(f.year, "2025");
  assert.equal(f.semester, "First");
});

// A stand-in for chrome.storage.local so the job survives "page loads" in tests.
function withStore(w, store) {
  w.chrome = w.chrome || {};
  w.chrome.storage = { local: {
    get: async (k) => (k in store ? { [k]: store[k] } : {}),
    set: async (o) => Object.assign(store, JSON.parse(JSON.stringify(o))),
    remove: async (k) => { delete store[k]; },
  } };
  return store;
}
const quietUi = () => { const log = []; return { log, say: (t) => log.push(t), progress: (j) => log.push("progress " + j.i), done: (md, m) => log.push("done " + m), noDownload: true }; };

test("next step: the page that loaded is the answer to the search we pressed", () => {
  const { w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]);
  const job = Object.assign(w.HTUSIS.newJob(["40201360", "40201341"]), { awaiting: true });
  const step = w.HTUSIS.nextStep(w.document, job);
  assert.equal(step.job.results[0].courseNo, "40201360");
  assert.equal(step.job.results[0].rows.length, 5);
  assert.equal(step.action, "search");
  assert.equal(step.courseNo, "40201341");
});

test("next step: a page that does not show our search is recorded, not mistaken for results", () => {
  const { w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]); // box shows 40201360
  const step = w.HTUSIS.nextStep(w.document, Object.assign(w.HTUSIS.newJob(["40201341"]), { awaiting: true }));
  assert.equal(step.job.results[0].rows.length, 0);
  assert.match(step.job.results[0].error, /did not show this search/);
  assert.equal(step.action, "finish");
});

test("next step: signed out ends the batch", () => {
  const { w } = makeDom("https://sis.htu.edu.jo/", "<form><input type=password></form>", ["extension/content/sis.js"]);
  const step = w.HTUSIS.nextStep(w.document, Object.assign(w.HTUSIS.newJob(["1", "2"].map((n) => "4020136" + n)), { awaiting: true }));
  assert.equal(step.action, "finish");
  assert.match(step.job.results[0].error, /signed out/);
});

test("batch types the number in Course Number and presses the page's Search, then continues after reload", async () => {
  const store = {};
  // Load 1: the student starts the job on the search page.
  let { w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]);
  withStore(w, store);
  let pressed = 0;
  const btn = w.document.getElementById("ctl00_ContentPlaceHolder1_btnSearch");
  btn.addEventListener("click", (e) => { e.preventDefault(); pressed++; });
  store.sisBatchJob = w.HTUSIS.newJob(["40201360", "40201341"]);
  assert.equal(await w.HTUSIS.runBatch(w.document, { delayMs: 0, ui: quietUi() }), "searching");
  assert.equal(pressed, 1);
  assert.equal(w.document.getElementById("ctl00_ContentPlaceHolder1_txtCRS_No").value, "40201360");
  assert.equal(store.sisBatchJob.awaiting, true);

  // Load 2: the SIS answered with the 5 sections; the script reads them and searches the next number.
  ({ w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]));
  withStore(w, store);
  w.document.getElementById("ctl00_ContentPlaceHolder1_btnSearch").addEventListener("click", (e) => { e.preventDefault(); pressed++; });
  assert.equal(await w.HTUSIS.runBatch(w.document, { delayMs: 0, ui: quietUi() }), "searching");
  assert.equal(pressed, 2);
  assert.equal(store.sisBatchJob.results[0].rows.length, 5);
  assert.equal(w.document.getElementById("ctl00_ContentPlaceHolder1_txtCRS_No").value, "40201341");

  // Load 3: the answer for 40201341 had no sections; the batch finishes and keeps the result for the planner.
  ({ w } = load(SIS_URL, "sis_course_search.html", ["extension/content/sis.js"]));
  withStore(w, store);
  w.document.getElementById("ctl00_ContentPlaceHolder1_txtCRS_No").value = "40201341";
  const ui = quietUi();
  assert.equal(await w.HTUSIS.runBatch(w.document, { delayMs: 0, ui }), "finished");
  assert.equal(store.sisBatchJob, undefined, "job cleared");
  const saved = store["sis:/classes.aspx#offered"];
  assert.ok(saved, "kept for the semester planner");
  assert.match(saved.md, /## 40201360 — Application Development \(5 sections\)/);
  assert.match(saved.md, /\| 3 \| 0 \| 3 \| Lina Hammad \| 10,00 - 11,30 ن خ/);
  assert.match(saved.md, /- 40201341 \(no sections in this term, or wrong number; SIS searched Year 2026 · First/);
  assert.match(ui.log.pop(), /done Done\. 1 of 2 courses found/);
});

test("Stop is honoured before the next search is pressed", async () => {
  const store = {};
  const { w } = load(SIS_URL, "sis_course_live.html", ["extension/content/sis.js"]);
  withStore(w, store);
  let pressed = 0;
  w.document.getElementById("ctl00_ContentPlaceHolder1_btnSearch").addEventListener("click", (e) => { e.preventDefault(); pressed++; });
  store.sisBatchJob = Object.assign(w.HTUSIS.newJob(["40201360", "40201341"]), { awaiting: true, stop: true });
  assert.equal(await w.HTUSIS.runBatch(w.document, { delayMs: 0, ui: quietUi() }), "finished");
  assert.equal(pressed, 0);
  assert.equal(store["sis:/classes.aspx#offered"].md.includes("Application Development"), true);
});

