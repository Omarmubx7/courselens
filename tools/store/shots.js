// Builds the Chrome Web Store pictures (1280x800 screenshots + 440x280 tile)
// from the real popup, using headless Edge/Chrome. Output: docs/store/*.png
// Run: node tools/store/shots.js
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "docs", "store");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "htu-store-"));

const BROWSERS = [
  process.env.CHROME,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const browser = BROWSERS.find((b) => fs.existsSync(b));
if (!browser) throw new Error("No Chrome/Edge found; set CHROME=<path>");

// Popup copy with a chrome.* stub; the hash picks which real popup state to show.
fs.cpSync(path.join(ROOT, "extension", "popup"), path.join(WORK, "popup"), { recursive: true });
fs.cpSync(path.join(ROOT, "extension", "lib"), path.join(WORK, "lib"), { recursive: true });
fs.cpSync(path.join(ROOT, "extension", "icons"), path.join(WORK, "icons"), { recursive: true });
fs.copyFileSync(path.join(__dirname, "stub.js"), path.join(WORK, "popup", "stub.js"));
const popupHtml = path.join(WORK, "popup", "popup.html");
fs.writeFileSync(popupHtml, fs.readFileSync(popupHtml, "utf8").replace("</head>", '<script src="stub.js"></script></head>'));
fs.copyFileSync(path.join(__dirname, "frame.html"), path.join(WORK, "frame.html"));

const shots = [
  ["1-course-ready", 1280, 800],
  ["2-criteria-examiner", 1280, 800],
  ["3-sis-sections", 1280, 800],
  ["4-semester-plan", 1280, 800],
  ["5-private", 1280, 800],
  ["tile-440x280", 440, 280],
];
fs.mkdirSync(OUT, { recursive: true });
for (const [name, w, h] of shots) {
  const file = path.join(OUT, name + ".png");
  const url = "file:///" + path.join(WORK, "frame.html").replace(/\\/g, "/") + "#" + name;
  execFileSync(browser, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
    "--force-device-scale-factor=1", "--user-data-dir=" + path.join(WORK, "profile"),
    "--window-size=" + w + "," + h, "--virtual-time-budget=4000", "--screenshot=" + file, url,
  ], { stdio: "ignore", timeout: 60000 });
  console.log("wrote", path.relative(ROOT, file));
}
fs.rmSync(WORK, { recursive: true, force: true });
