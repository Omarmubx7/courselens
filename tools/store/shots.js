// Builds the Chrome Web Store pictures (1280x800 screenshots + 440x280 tile)
// from the real popup, using headless Edge/Chrome. Output: docs/store/*.png
// Run: node tools/store/shots.js
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
// New headless Edge returns before the picture is written, so wait for the file.
function waitForFile(file, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
  throw new Error("Browser did not write " + file);
}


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
// The 3D eye (promo/assets/brand-3d), large, for the pictures.
fs.copyFileSync(path.join(ROOT, "promo", "assets", "brand-3d", "logo-512.png"), path.join(WORK, "icons", "logo-512.png"));
fs.copyFileSync(path.join(__dirname, "stub.js"), path.join(WORK, "popup", "stub.js"));
const popupHtml = path.join(WORK, "popup", "popup.html");
fs.writeFileSync(popupHtml, fs.readFileSync(popupHtml, "utf8").replace("</head>", '<script src="stub.js"></script></head>'));
fs.copyFileSync(path.join(__dirname, "frame.html"), path.join(WORK, "frame.html"));
// The site's fonts, so the pictures match courselens.mubx.dev.
const FONTS = path.join(ROOT, "node_modules", "@fontsource-variable");
fs.mkdirSync(path.join(WORK, "fonts"));
fs.copyFileSync(path.join(FONTS, "archivo", "files", "archivo-latin-wdth-normal.woff2"), path.join(WORK, "fonts", "archivo.woff2"));
fs.copyFileSync(path.join(FONTS, "jetbrains-mono", "files", "jetbrains-mono-latin-wght-normal.woff2"), path.join(WORK, "fonts", "mono.woff2"));

const shots = [
  ["1-course-ready", 1280, 800],
  ["2-criteria-examiner", 1280, 800],
  ["3-video-transcripts", 1280, 800],
  ["4-semester-plan", 1280, 800],
  ["5-private", 1280, 800],
  ["tile-440x280", 440, 280],
  ["og-1200x630", 1200, 630],
  ["marquee-1400x560", 1400, 560],
  ["icon-180", 180, 180],
];
fs.mkdirSync(OUT, { recursive: true });
for (const [name, w, h] of shots) {
  const file = path.join(OUT, name + ".png");
  const url = "file:///" + path.join(WORK, "frame.html").replace(/\\/g, "/") + "#" + name;
  fs.rmSync(file, { force: true });
  execFileSync(browser, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
    "--force-device-scale-factor=1", "--user-data-dir=" + path.join(WORK, "profile"),
    "--window-size=" + w + "," + h, "--virtual-time-budget=4000", "--screenshot=" + file, url,
  ], { stdio: "ignore", timeout: 60000 });
  waitForFile(file);
  console.log("wrote", path.relative(ROOT, file));
}
// The site's link preview and home-screen icon come from the same frame.
fs.copyFileSync(path.join(OUT, "og-1200x630.png"), path.join(ROOT, "site", "public", "img", "og.png"));
fs.copyFileSync(path.join(OUT, "icon-180.png"), path.join(ROOT, "site", "public", "img", "icon-180.png"));
try { fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {} // Windows can still hold the browser profile
