// Guards on what ships to students. A change that fails here adds reach the
// extension did not have; change the list only on purpose, after reading it.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "extension");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
const files = fs.readdirSync(ROOT, { recursive: true })
  .filter((f) => /\.(js|html|py|ps1|sh|cmd|json|css)$/.test(f) && !f.startsWith("vendor"))
  .map((f) => [f.replace(/\\/g, "/"), fs.readFileSync(path.join(ROOT, f), "utf8")]);

test("the extension asks for no new permission or site", () => {
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "nativeMessaging", "scripting", "storage", "unlimitedStorage"]);
  assert.deepEqual([...manifest.host_permissions].sort(), [
    "https://elearning.htu.edu.jo/*", "https://hatuniversity-my.sharepoint.com/*", "https://hatuniversity.sharepoint.com/*",
    "https://sis.htu.edu.jo/*", "https://teams.cloud.microsoft/*", "https://teams.microsoft.com/*"]);
  assert.equal(manifest.content_security_policy, undefined, "the browser's strict default must stay");
  assert.equal(manifest.externally_connectable, undefined);
});

test("no code is built from text or loaded from the internet", () => {
  const banned = /\beval\s*\(|new Function\s*\(|<script[^>]+src\s*=\s*["']?(https?:)?\/\/|importScripts\(\s*["']https?:|\bimport\(\s*["']https?:|\b(irm|iwr)\b[^\n]*\|\s*iex|\b(curl|wget)\b[^\n]*\|\s*(ba)?sh\b/;
  for (const [name, text] of files) assert.doesNotMatch(text, banned, name);
});

test("the shipped code names no unknown internet address", () => {
  const known = new Set(("elearning.htu.edu.jo elearning.zu.edu.jo sis.htu.edu.jo hatuniversity.sharepoint.com hatuniversity-my.sharepoint.com " +
    "teams.microsoft.com teams.cloud.microsoft drive.google.com drive.usercontent.google.com docs.google.com www.youtube.com player.vimeo.com " +
    "download.pytorch.org www.python.org aka.ms github.com api.github.com courselens.mubx.dev www.w3.org chromewebstore.google.com addons.mozilla.org " +
    "chatgpt.com claude.ai gemini.google.com copilot.microsoft.com chat.deepseek.com www.paypal.com elearning.").split(" "));
  for (const [name, text] of files) {
    for (const [, host] of text.matchAll(/https?:\/\/([a-zA-Z0-9.-]+\.[a-zA-Z0-9-]*)/g)) {
      assert.ok(known.has(host.toLowerCase()), name + " names " + host);
    }
  }
});
