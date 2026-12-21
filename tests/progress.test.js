const test = require("node:test");
const assert = require("node:assert/strict");
const { secondsLeft, label } = require("../extension/lib/progress.js");

test("time left follows the pace so far and never beats the 1.5 s rule", () => {
  const start = 1000000;
  assert.equal(secondsLeft(start, 10, 20, start + 40000), 40); // 4 s a page, 10 left
  assert.equal(secondsLeft(start, 10, 20, start + 100), 15); // never faster than 1.5 s
  assert.equal(secondsLeft(start, 0, 20, start), 60); // no pace yet
  assert.equal(secondsLeft(start, 20, 20, start + 5000), 0);
  assert.equal(secondsLeft("", 0, 0), 0);
  assert.equal(label(0), "almost done");
  assert.equal(label(12), "about 15 sec left");
  assert.equal(label(150), "about 3 min left");
  assert.equal(label(3900), "about 1 h 5 min left");
});

test("progress is stored apart and read back as one course; older records still read", () => {
  const { split, merge, changed, keyFor } = require("../extension/lib/progress.js");
  const course = { courseId: "7", status: "running", pages: [{}], done: 1, total: 3, current: "a", updatedAt: "2026-01-01T10:00:00Z" };
  const { main, progress } = split(course);
  assert.ok(!("done" in main));
  assert.deepEqual(merge(main, progress), course);
  assert.deepEqual(merge(course, undefined), course);

  const moved = { [keyFor("7")]: { newValue: { done: 2, total: 3, updatedAt: "2026-01-01T10:00:05Z" } } };
  assert.equal(changed(course, moved, "7").done, 2);
  assert.equal(changed(course, moved, "8"), undefined);
  assert.equal(changed(null, moved, "7"), undefined);
  // The course record changed and the progress record did not: the bars stay.
  assert.equal(changed(course, { "crawl:7": { newValue: Object.assign({}, main, { status: "done" }) } }, "7").done, 1);
  assert.equal(changed(course, { "crawl:7": {} }, "7"), null);
});
