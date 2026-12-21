const test = require("node:test");
const assert = require("node:assert/strict");
const HTDebug = require("../extension/lib/debug.js");
const { cleanMoodleNoise } = require("../extension/lib/bundle.js");

test("the debug log keeps no secrets, names or page text", () => {
  const out = JSON.stringify(HTDebug.clean({
    url: "https://elearning.htu.edu.jo/mod/page/view.php?id=5&sesskey=AbCdEf123",
    message: "failed sesskey=AbCdEf123 token: zzz for someone@example.com 20201234567",
    title: "Lecture by a student", markdown: "page text", id: "v1",
  }));
  ["AbCdEf123", "zzz", "someone@", "20201234567", "Lecture by", "page text"].forEach((secret) => assert.ok(!out.includes(secret), secret + " leaked: " + out));
  assert.match(out, /view\.php\?id=5/);
});

test("a repeated post summary is dropped, and long lines stay fast", () => {
  const post = "I could not open the lab file for week three of this course";
  assert.equal(cleanMoodleNoise(post + " ... " + post + " and it says access denied."), post + " and it says access denied.");
  assert.equal(cleanMoodleNoise("Wait ... what is this"), "Wait ... what is this");
  const long = Array.from({ length: 60000 }, (_, i) => "w" + (i * 7919) % 10007).join(" ");
  const began = Date.now();
  cleanMoodleNoise(long);
  assert.ok(Date.now() - began < 1500, "took " + (Date.now() - began) + " ms");
});
