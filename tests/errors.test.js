const test = require("node:test");
const assert = require("node:assert/strict");
const { explain, line, RULES } = require("../extension/lib/errors");

const cases = [
  ["Specified native messaging host not found.", /video reader is not installed/, /Install the video reader/],
  ["Access to the specified native messaging host is forbidden.", /different copy of CourseLens/, /Install the video reader/],
  ["connectNative failed: No such native application com.htu.bridge.transcriber", /video reader is not installed/, /Install the video reader/],
  ["sesskey not found on the course page", /session expired/i, /sign in/i],
  ["Session expired while fetching https://elearning.htu.edu.jo/course/view.php?id=8356", /session expired/i, /sign in/i],
  ["HTTP 403 loading https://elearning.htu.edu.jo/x", /refused the request/i, /Sign out and back in/],
  ["HTTP 404 loading https://elearning.htu.edu.jo/x", /not found/i, /hidden from students/],
  ["HTTP 500 listing the course activities", /server error/i, /Wait a few minutes/],
  ["TypeError: Failed to fetch", /Cannot reach/i, /connection/i],
  ["QUOTA_BYTES quota exceeded", /local storage is full/i, /storage/i],
  ["could not download audio", /could not be downloaded/i, /yt-dlp/],
  ["empty transcript", /No speech/i, /bundle/],
  ["A crawl is already running", /already running/i, /Cancel/],
];

for (const [raw, titleMatch, fixMatch] of cases) {
  test("explains: " + raw.slice(0, 45), () => {
    const ex = explain(raw);
    assert.match(ex.title, titleMatch);
    assert.match(ex.fix, fixMatch);
    assert.equal(ex.raw, raw);
  });
}

test("unknown errors stay actionable and keep the raw message", () => {
  const ex = explain(new Error("something bizarre happened"));
  assert.equal(ex.title, "Unexpected error");
  assert.match(ex.fix, /something bizarre happened/);
  assert.match(ex.fix, /chrome:\/\/extensions/);
});

test("line() joins title and fix on one line", () => {
  const s = line("sesskey not found on the course page");
  assert.match(s, / — /);
  assert.ok(!s.includes("\n"));
});

test("every rule has title and fix text", () => {
  for (const r of RULES) {
    assert.ok(r.title && r.fix, "rule missing text: " + r.match);
  }
});
