const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const DIR = path.join(__dirname, "..", "tools", "transcriber");
const PY = ["python3", "python"].find((p) => spawnSync(p, ["-c", "pass"]).status === 0);

test("the helper says why a download failed", { skip: !PY && "Python is not installed" }, () => {
  const code = "import host, sys\nlog = 'WARNING: x\\nERROR: [youtube] abc: Private video. Sign in\\n'\nsys.__stdout__.write(host.download_error(log) + '|' + host.download_error(''))";
  const r = spawnSync(PY, ["-B", "-c", code], { cwd: DIR, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "could not download audio: ERROR: [youtube] abc: Private video. Sign in|could not download audio");
});

test("YouTube captions in the video's own language beat a machine translation", { skip: !PY && "Python is not installed" }, () => {
  const code = [
    "import host, sys",
    "pick = lambda names: host.caption_order(names)",
    "sys.__stdout__.write(pick(['cap.ar.vtt', 'cap.en-orig.vtt', 'cap.en.vtt'])[0] + '|' + pick(['cap.en-ar.vtt', 'cap.en.vtt'])[0])",
  ].join("\n");
  const r = spawnSync(PY, ["-B", "-c", code], { cwd: DIR, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "cap.en-orig.vtt|cap.en.vtt");
});
