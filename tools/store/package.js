// Builds the Chrome Web Store upload: dist/htu-bridge-<version>.zip with
// manifest.json at the root of the zip (what the store expects).
// Run: npm run package
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const EXT = path.join(ROOT, "extension");
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));

// Store checks we can do locally.
const problems = [];
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) problems.push("version must be 1-4 dot-separated numbers");
if ((manifest.description || "").length > 132) problems.push("description is over 132 characters");
["16", "32", "48", "128"].forEach((s) => { if (!fs.existsSync(path.join(EXT, manifest.icons[s]))) problems.push("missing icon " + s); });
const extra = (manifest.host_permissions || []).filter((h) => !/^https:\/\/(elearning|sis)\.htu\.edu\.jo\/\*$/.test(h));
if (extra.length) problems.push("unexpected host permissions: " + extra.join(", "));
const bundled = JSON.parse(fs.readFileSync(path.join(EXT, "config.json"), "utf8"));
const updates = JSON.parse(fs.readFileSync(path.join(EXT, "updates", "config.json"), "utf8"));
if (JSON.stringify(bundled.packs) !== JSON.stringify(updates.packs)) problems.push("pack versions differ between config.json and updates/config.json");
if (problems.length) { console.error("Not packaged:\n- " + problems.join("\n- ")); process.exit(1); }

const dist = path.join(ROOT, "dist");
fs.mkdirSync(dist, { recursive: true });
const zip = path.join(dist, "htu-bridge-" + manifest.version + ".zip");
if (fs.existsSync(zip)) fs.rmSync(zip);

if (process.platform === "win32") {
  // Compress-Archive on Windows PowerShell 5 writes "\" in entry names, which
  // the store rejects; write the entries ourselves with "/".
  const q = (s) => "'" + s.replace(/'/g, "''") + "'";
  execFileSync("powershell", ["-NoProfile", "-Command", [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem",
    "$src=" + q(EXT), "$z=[System.IO.Compression.ZipFile]::Open(" + q(zip) + ",'Create')",
    "try { Get-ChildItem -LiteralPath $src -Recurse -File | ForEach-Object {" +
      " $name=$_.FullName.Substring($src.Length+1).Replace('\\','/');" +
      " [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$_.FullName,$name,'Optimal') } } finally { $z.Dispose() }",
  ].join("; ")], { stdio: "inherit" });
} else {
  execFileSync("zip", ["-qr", "-X", zip, ".", "-x", "*.DS_Store"], { cwd: EXT, stdio: "inherit" });
}
console.log("Built " + path.relative(ROOT, zip) + " (" + Math.round(fs.statSync(zip).size / 1024) + " KB) — upload it at https://chrome.google.com/webstore/devconsole");
