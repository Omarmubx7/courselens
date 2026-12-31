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
  ["could not download audio", /could not be downloaded/i, /setup again/],
  ["empty transcript", /No speech/i, /course page/],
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

for (const [raw, titleMatch, fixMatch] of [
  ["could not download audio: ERROR: [youtube] abc: Private video. Sign in if you've been granted access", /video is private/i, /lecturer/i],
  ["could not download audio: ERROR: [youtube] abc: Video unavailable", /removed or unavailable/i, /course page/i],
  ["could not download audio: ERROR: [youtube] abc: Sign in to confirm you're not a bot", /asked for a sign-in/i, /later/i],
  ["stalled: no progress from the video reader", /stopped responding/i, /Get the missing/i],
]) {
  test("video failure: " + raw.slice(0, 60), () => {
    const ex = explain(raw);
    assert.match(ex.title, titleMatch);
    assert.match(ex.fix, fixMatch);
  });
}

// Real yt-dlp lines end with a github.com/yt-dlp link, which must not read as "helper broken".
for (const [raw, title] of [
  ["could not download audio: ERROR: [youtube] abc: Private video. Sign in if you've been granted access to this video. See https://github.com/yt-dlp/yt-dlp/wiki/FAQ", /video is private/i],
  ["could not download audio: ERROR: [youtube] abc: Sign in to confirm you're not a bot. Use --cookies. See https://github.com/yt-dlp/yt-dlp/wiki/FAQ", /asked for a sign-in/i],
  ["could not download audio: ERROR: [vimeo] 1: Some new failure; please report this issue on https://github.com/yt-dlp/yt-dlp/issues", /could not be downloaded/i],
  ["file download failed (HTTP 404)", /file could not be fetched/i],
  ["not an eLearning video file", /file could not be fetched/i],
  ["video larger than 2048 MB", /file could not be fetched/i],
]) {
  test("full message: " + raw.slice(0, 70), () => assert.match(explain(raw).title, title));
}

test("video failure advice is in plain words", () => {
  for (const raw of ["could not download audio", "empty transcript", "whisper model failed"]) {
    assert.doesNotMatch(explain(raw).fix, /yt-dlp|HTU_WHISPER|selftest|Python|\.ps1|\.sh\b/);
  }
});

test("full message: eLearning asked to sign in again", () => assert.match(explain("eLearning asked to sign in again; open it, sign in, and capture the course again").title, /file could not be fetched/i));
test("full message: an old video reader says why to update", () => {
  const e = explain("this video needs the updated helper: run the helper setup again");
  assert.match(e.title, /out of date/i);
  assert.match(e.fix, /uploaded/i);
});

test("a video problem comes with numbered steps and one button's action", () => {
  const e = explain("could not download audio");
  assert.equal(e.action, "setup");
  assert.ok(e.steps.length >= 2);
  assert.equal(explain("Private video").action, "retry");
  const unknown = explain("boom");
  assert.equal(unknown.action, "reload");
  assert.match(unknown.steps.join(" "), /Refresh the page/);
});
