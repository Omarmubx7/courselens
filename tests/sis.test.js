const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers");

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
