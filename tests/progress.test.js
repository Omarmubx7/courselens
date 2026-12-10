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
