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
  ["tools/transcriber/host.cmd", "extension/install/host.cmd"],
  ["tools/transcriber/host.sh", "extension/install/host.sh"],
  ["tools/transcriber/host.py", "extension/install/host.py"],
  ["tools/transcriber/selftest.py", "extension/install/selftest.py"],
];

const { makeWindowsInstaller, makeUnixInstaller } = require("../extension/install/oneclick.js");

for (const [src, copy] of pairs) {
  test(copy + " is identical to " + src, () => {
    assert.ok(read(src).equals(read(copy)), "bundled installer drifted from " + src);
  });
}

test("install page covers the disclosed surface and live check", () => {
  const html = readText("extension/setup/index.html");
  const js = readText("extension/setup/helper.js") + readText("extension/install/oneclick.js");
  assert.match(html, /names|never/i);
  for (const token of ["install.ps1", "install.sh", "uninstall", "PyTorch", "460 MB", "connectNative"]) {
    assert.ok((html + js).includes(token) || html.includes(token), "missing: " + token);
  }
  assert.match(js, /com\.htu\.bridge\.transcriber/);
});

test("one-click installers embed the extension id and complete helper payload", () => {
  const files = Object.fromEntries(pairs.slice(4).map(([, copy]) => [require("path").basename(copy), readText(copy)]));
  files["install.ps1"] = readText("extension/install/install.ps1");
  files["install.sh"] = readText("extension/install/install.sh");
  files["uninstall.ps1"] = readText("extension/install/uninstall.ps1");
  files["uninstall.sh"] = readText("extension/install/uninstall.sh");
  const id = "a".repeat(32);
  const windows = makeWindowsInstaller(files, id);
  assert.match(windows, /CourseLens/);
  assert.ok(windows.includes("###HTU_PAYLOAD###"));
  assert.ok(windows.split("\n").every((line) => line.length < 1000), "cmd command lines must stay short");

  for (const mac of [false, true]) {
    const unix = makeUnixInstaller(files, id, mac);
    assert.match(unix, /^#!\/bin\/sh/);
    assert.ok(unix.includes(id));
    assert.match(unix, /host\.py/);
    assert.match(unix, /install\.sh/);
  }
  assert.throws(() => makeWindowsInstaller(files, "not-an-id"), /Invalid extension id/);
});

test("a reinstall keeps the copies of the extension that were already allowed", () => {
  assert.match(readText("extension/install/install.ps1"), /ConvertFrom-Json\)\.allowed_origins/);
  assert.match(readText("extension/install/install.sh"), /before \+ new\["allowed_origins"\]/);
});

// Linux distributions and Homebrew refuse "pip install" outside a private environment.
test("installers keep the packages in a private environment", () => {
  const sh = readText("tools/transcriber/install.sh");
  assert.match(sh, /python3 -m venv/);
  assert.doesNotMatch(sh, /--user |python3 -m pip/);
  assert.match(readText("tools/transcriber/host.sh"), /venv\/bin\/python/);
  assert.match(readText("tools/transcriber/install.ps1"), /-m venv/);
  for (const [, copy] of pairs.filter(([src]) => src.endsWith(".sh"))) {
    assert.ok(!readText(copy).includes("\r"), copy + " has Windows line endings");
  }
});

test("install.ps1 keeps the Chrome registry registration and no-admin scope", () => {
  const s = readText("tools/transcriber/install.ps1");
  assert.match(s, /HKCU:\\Software\\Google\\Chrome\\NativeMessagingHosts/);
  assert.match(s, /ValidatePattern\('\^\(\[a-p\]\{32\}\|htu-bridge@htu-bridge\)\$'\)/);
  // Firefox: registered by add-on id under Mozilla's key, not by origin.
  assert.match(s, /allowed_extensions = @\(\$ExtensionId\)/);
  assert.match(s, /HKCU:\\Software\\Mozilla\\NativeMessagingHosts/);
  assert.doesNotMatch(s, /Start-Process[^\n]*-Verb\s+RunAs/i); // never elevate
});

test("Firefox package: event-page background loads the same libs, fixed add-on id", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "..", "tools", "store", "package.js"), "utf8");
  assert.match(src, /FIREFOX_ID = "htu-bridge@htu-bridge"/);
  assert.match(src, /data_collection_permissions: \{ required: \["none"\] \}/);
  const sw = fs.readFileSync(path.join(__dirname, "..", "extension", "background", "sw.js"), "utf8");
  assert.match(sw, /if \(typeof importScripts === "function"\) importScripts\(/);
  for (const f of ["extension/setup/helper.js", "extension/install/oneclick.js"]) {
    assert.match(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), /htu-bridge@htu-bridge/, f);
  }
});

test("the helper gives turbo only to strong computers, with a lighter model behind it", () => {
  const host = readText("tools/transcriber/host.py");
  assert.match(host, /return TURBO if cpus >= 8 and ram >= BOTH_MODELS_GB else "small"/);
  assert.match(host, /LIGHTER = \{TURBO: "small", "small": "base"\}/);
});
