const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p));
const readText = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const pairs = [
  ["tools/transcriber/install.ps1", "extension/install/install.ps1"],
  ["tools/transcriber/install.sh", "extension/install/install.sh"],
  ["tools/transcriber/uninstall.ps1", "extension/install/uninstall.ps1"],
  ["tools/transcriber/uninstall.sh", "extension/install/uninstall.sh"],
];

for (const [src, copy] of pairs) {
  test(copy + " is identical to " + src, () => {
    assert.ok(read(src).equals(read(copy)), "bundled installer drifted from " + src);
  });
}

test("install page covers the disclosed surface and live check", () => {
  const html = readText("extension/install/index.html");
  const js = readText("extension/install/install.js");
  assert.match(html, /names|never/i);
  for (const token of ["install.ps1", "install.sh", "uninstall", "chrome://extensions", "PyTorch", "460 MB", "connectNative"]) {
    assert.ok((html + js).includes(token) || html.includes(token), "missing: " + token);
  }
  assert.match(js, /com\.htu\.bridge\.transcriber/);
});

test("install.ps1 keeps the Chrome registry registration and no-admin scope", () => {
  const s = readText("tools/transcriber/install.ps1");
  assert.match(s, /HKCU:\\Software\\Google\\Chrome\\NativeMessagingHosts/);
  assert.match(s, /ValidatePattern\('\^\[a-p\]\{32\}\$'\)/);
  assert.doesNotMatch(s, /Start-Process[^\n]*-Verb\s+RunAs/i); // never elevate
});
