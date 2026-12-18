// Builds the store uploads, with manifest.json at the root of each zip:
//   dist/courselens-<version>-chrome.zip   Chrome, Edge, Opera, Brave, Vivaldi
//   dist/courselens-<version>-firefox.zip  Firefox (addons.mozilla.org)
// Run: npm run package            (both)
//      npm run package -- firefox (one)
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const EXT = path.join(ROOT, "extension");
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
const FIREFOX_ID = "htu-bridge@htu-bridge"; // fixed: the helper installers allow exactly this id

// Store checks we can do locally.
const problems = [];
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) problems.push("version must be 1-4 dot-separated numbers");
if ((manifest.description || "").length > 132) problems.push("description is over 132 characters");
["16", "32", "48", "128"].forEach((s) => { if (!fs.existsSync(path.join(EXT, manifest.icons[s]))) problems.push("missing icon " + s); });
// HTU sites, plus the Teams/SharePoint sites the Teams reader works on (checked against its config below).
const extra = (manifest.host_permissions || []).filter((h) => !/^https:\/\/(elearning|sis)\.htu\.edu\.jo\/\*$/.test(h) && !/^https:\/\/(teams\.microsoft\.com|teams\.cloud\.microsoft|hatuniversity(?:-my)?\.sharepoint\.com)\/\*$/.test(h));
if (extra.length) problems.push("unexpected host permissions: " + extra.join(", "));
const bundled = JSON.parse(fs.readFileSync(path.join(EXT, "config.json"), "utf8"));
const updates = JSON.parse(fs.readFileSync(path.join(EXT, "updates", "config.json"), "utf8"));
if (JSON.stringify(bundled.packs) !== JSON.stringify(updates.packs)) problems.push("pack versions differ between config.json and updates/config.json");
// Teams sites are optional (asked for in the popup); the reader may only target sites the manifest lists.
const optional = new Set((manifest.host_permissions || []).filter((h) => !/\.htu\.edu\.jo\/\*$/.test(h)));
const teamsSites = bundled.teams ? [...(bundled.teams.hosts || []), ...(bundled.teams.file_hosts || []), ...(bundled.teams.video_hosts || [])] : [];
teamsSites.filter((h) => !optional.has(h)).forEach((h) => problems.push("Teams site not in host_permissions: " + h));
[...optional].filter((h) => !teamsSites.includes(h)).forEach((h) => problems.push("host permission not used by the Teams reader: " + h));
const swSource = fs.readFileSync(path.join(EXT, "background", "sw.js"), "utf8");
const swImports = (/importScripts\(([^)]*)\)/.exec(swSource) || [])[1] || "";
const swLibs = (swImports.match(/"([^"]+)"/g) || []).map((s) => path.posix.normalize("background/" + s.slice(1, -1)));
if (!swLibs.length) problems.push("could not read the libraries sw.js imports");
if (problems.length) { console.error("Not packaged:\n- " + problems.join("\n- ")); process.exit(1); }

// Firefox: no background service worker (it uses an event page that loads the
// same libraries first), a fixed add-on id, and the options page as options_ui.
function firefoxManifest(m) {
  const f = JSON.parse(JSON.stringify(m));
  // pdf.js loads here too: Firefox reads PDFs in the background (see crawl.js).
  f.background = { scripts: ["vendor/pdfjs/pdf.min.js", "lib/pdf.js", ...swLibs, "background/sw.js"] };
  f.browser_specific_settings = {
    gecko: {
      id: FIREFOX_ID,
      // 140 / 142 are the first versions that know data_collection_permissions.
      strict_min_version: "140.0",
      data_collection_permissions: { required: ["none"] },
    },
    gecko_android: { strict_min_version: "142.0" },
  };
  if (f.options_page) { f.options_ui = { page: f.options_page, open_in_tab: true }; delete f.options_page; }
  return f;
}

const TARGETS = {
  chrome: { manifest: (m) => m, store: "Chrome Web Store / Edge Add-ons / Opera add-ons" },
  firefox: { manifest: firefoxManifest, store: "https://addons.mozilla.org/developers/" },
};

function zipDir(src, zip) {
  if (process.platform === "win32") {
    // Compress-Archive on Windows PowerShell 5 writes "\" in entry names, which
    // the stores reject; write the entries ourselves with "/".
    const q = (s) => "'" + s.replace(/'/g, "''") + "'";
    execFileSync("powershell", ["-NoProfile", "-Command", [
      "$ErrorActionPreference='Stop'",
      "Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem",
      "$src=" + q(src), "$z=[System.IO.Compression.ZipFile]::Open(" + q(zip) + ",'Create')",
      "try { Get-ChildItem -LiteralPath $src -Recurse -File | ForEach-Object {" +
        " $name=$_.FullName.Substring($src.Length+1).Replace('\\','/');" +
        " [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$_.FullName,$name,'Optimal') } } finally { $z.Dispose() }",
    ].join("; ")], { stdio: "inherit" });
  } else {
    execFileSync("zip", ["-qr", "-X", zip, ".", "-x", "*.DS_Store"], { cwd: src, stdio: "inherit" });
  }
}

const wanted = process.argv.slice(2).filter((a) => TARGETS[a]);
const dist = path.join(ROOT, "dist");
fs.mkdirSync(dist, { recursive: true });
// dist/latest always holds the newest build under fixed names, so installs and
// shortcuts never need a new file name after an update.
const latest = path.join(dist, "latest");
fs.mkdirSync(latest, { recursive: true });
for (const name of wanted.length ? wanted : Object.keys(TARGETS)) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "htu-pkg-"));
  fs.cpSync(EXT, stage, { recursive: true });
  fs.writeFileSync(path.join(stage, "manifest.json"), JSON.stringify(TARGETS[name].manifest(manifest), null, 2) + "\n");
  const zip = path.join(dist, "courselens-" + manifest.version + "-" + name + ".zip");
  if (fs.existsSync(zip)) fs.rmSync(zip);
  zipDir(stage, zip);
  // Unpacked copy for Chrome's "Load unpacked" (just press reload after an update).
  if (name === "chrome") {
    const unpacked = path.join(latest, "chrome-unpacked");
    fs.rmSync(unpacked, { recursive: true, force: true });
    fs.cpSync(stage, unpacked, { recursive: true });
  }
  fs.rmSync(stage, { recursive: true, force: true });
  // Firefox Developer Edition installs an .xpi from file (same bytes as the zip).
  if (name === "firefox") {
    fs.copyFileSync(zip, zip.replace(/\.zip$/, ".xpi"));
    fs.copyFileSync(zip, path.join(latest, "htu-bridge-firefox.xpi"));
  } else fs.copyFileSync(zip, path.join(latest, "htu-bridge-chrome.zip"));
  console.log("Built " + path.relative(ROOT, zip) + " (" + Math.round(fs.statSync(zip).size / 1024) + " KB) → " + TARGETS[name].store);
}
fs.writeFileSync(path.join(latest, "VERSION.txt"), [
  "HTU Bridge " + manifest.version + "  (built " + new Date().toLocaleString() + ")",
  "",
  "Firefox: about:addons -> gear -> Install Add-on From File -> htu-bridge-firefox.xpi",
  "Chrome/Edge/Brave/Opera: extensions page -> Developer mode -> Load unpacked -> chrome-unpacked folder (once);",
  "  after each update just press the reload button on HTU Bridge.",
].join("\n") + "\n");
console.log("Newest build also in " + path.relative(ROOT, latest) + " (fixed names)");
