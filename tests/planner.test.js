const test = require("node:test");
const assert = require("node:assert/strict");
require("../extension/lib/bundle");
const { plannerMarkdown, parseMoodleDate, briefDates } = require("../extension/lib/planner");

const BRIEF = "PDF text (5/5 pages):\n\nIssue Date 31/10/2026 Formative Assessment dates From 08/11/2026 to 07/01/2027 Submission Date 12/01/2027\n\n" +
  "Activity 1 (Submission: 3/12/2026) Learning Outcomes and Assessment Criteria Learning Outcome Pass Merit Distinction " +
  "LO1 Discuss data. P1 Discuss how data supports processes M1 Assess the value of data D1 Evaluate the wider implications";

const CRAWLS = [
  {
    courseId: 8348, courseTitle: "Business Process Support", updatedAt: "2026-12-06T10:00:00Z",
    pages: [
      { type: "resource", title: "Brief", markdown: BRIEF },
      { type: "lecture", title: "Decision Making", markdown: "" },
      { type: "assignment", title: "Activity 1 upload", markdown: "", deadlines: ["Due: Thursday, 10 December 2026, 11:59 PM", "sometime soon"] },
    ],
  },
  {
    courseId: 8356, courseTitle: "Networking", updatedAt: "2026-11-20T10:00:00Z",
    pages: [{ type: "assignment", title: "Lab report", markdown: "", deadlines: ["Due: Monday, 7 December 2026, 9:00 AM"] }],
  },
];

test("Moodle dates parse with 12-hour times", () => {
  const r = parseMoodleDate("Due: Thursday, 10 December 2026, 11:59 PM");
  assert.equal(r.label, "Due");
  assert.equal(r.date.getFullYear(), 2026);
  assert.equal(r.date.getMonth(), 11);
  assert.equal(r.date.getDate(), 10);
  assert.equal(r.date.getHours(), 23);
  assert.equal(parseMoodleDate("Opened: 1 March 2027, 12:00 AM").date.getHours(), 0);
  assert.equal(parseMoodleDate("no date here"), null);
});

test("brief dates are read day/month/year", () => {
  const labels = briefDates(BRIEF).map((d) => d.label + " " + d.date.getDate() + "/" + (d.date.getMonth() + 1));
  assert.ok(labels.includes("Activity 1 submission 3/12"));
  assert.ok(labels.includes("Submission Date 12/1"));
  assert.ok(labels.includes("Issue Date 31/10"));
  assert.ok(labels.includes("Formative assessment window closes 7/1"));
});

test("planner lists all courses' deadlines in date order with days left", () => {
  const md = plannerMarkdown({ crawls: CRAWLS, now: "2026-12-06T12:00:00", pack: "## Your role\nplanner" });
  assert.match(md, /^---\ntype: semester_plan\n/);
  assert.match(md, /^courses: 2$/m);
  assert.match(md, /<!-- CONTEXT PACK -->\n## Your role/);
  const next = md.split("## Next 14 days")[1].split("## ")[0];
  assert.ok(next.indexOf("Lab report") < next.indexOf("Activity 1 upload"), "sorted by date across courses");
  assert.match(next, /\| Mon 7 Dec 2026, 09:00 \| tomorrow \| Networking \| Due: Lab report \|/);
  assert.match(next, /in 4 days \| Business Process Support/);
  assert.match(md, /## Later this semester[\s\S]*Submission Date: Brief _\(brief\)_/);
  assert.match(md, /## Passed in the last 14 days[\s\S]*Activity 1 submission/);
  assert.match(md, /## Dates I could not read\n\n- Business Process Support · Activity 1 upload: sometime soon/);
});

test("planner shows criteria, topics, stale captures and saved SIS pages", () => {
  const sis = [{ path: "/Schedule.aspx", title: "My Schedule", savedAt: "2026-12-05T08:00:00Z",
    md: "<!-- SIS page /Schedule.aspx -->\n\n# SIS: My Schedule\n\n## Week\n\n| Day | Course |\n|---|---|\n| Sun | BPS |\n" }];
  const md = plannerMarkdown({ crawls: CRAWLS, now: "2026-12-06T12:00:00", sis });
  assert.match(md, /### Business Process Support[\s\S]*- \[ \] \*\*P1\*\*: Discuss how data supports processes/);
  assert.match(md, /Topics \(in course order\): Decision Making/);
  assert.match(md, /### Networking\n\n_1 pages captured · captured 16 days ago_\n\n> Captured over a week ago/);
  assert.match(md, /### SIS: My Schedule\n\n_saved Sat 5 Dec 2026_/);
  assert.match(md, /^##### Week$/m, "SIS headings sit under the SIS section");
  assert.match(md, /\| Sun \| BPS \|/);
});

test("planner without SIS pages tells the student how to add the timetable", () => {
  const md = plannerMarkdown({ crawls: CRAWLS, now: "2026-12-06T12:00:00" });
  assert.match(md, /No SIS pages saved yet/);
});
