// Real popup pictures for the landing page (site/img), at 2x for sharp screens.
// Run: node tools/store/site-shots.js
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
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "htu-site-"));
const browser = [process.env.CHROME, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome"].filter(Boolean).find((b) => fs.existsSync(b));
if (!browser) throw new Error("No Chrome/Edge found; set CHROME=<path>");

for (const dir of ["popup", "lib", "icons"]) fs.cpSync(path.join(ROOT, "extension", dir), path.join(WORK, dir), { recursive: true });
fs.copyFileSync(path.join(__dirname, "stub.js"), path.join(WORK, "popup", "stub.js"));
const html = path.join(WORK, "popup", "popup.html");
fs.writeFileSync(html, fs.readFileSync(html, "utf8").replace("</head>", '<script src="stub.js"></script></head>'));

const out = path.join(ROOT, "site", "public", "img");
fs.mkdirSync(out, { recursive: true });
for (const [state, height] of [["course", 360], ["running", 290]]) {
  const file = path.join(out, "popup-" + state + ".png");
  fs.rmSync(file, { force: true });
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
    "--force-device-scale-factor=2", "--user-data-dir=" + path.join(WORK, "profile"), "--window-size=340," + height,
    "--virtual-time-budget=3000", "--screenshot=" + file, "file:///" + html.replace(/\\/g, "/") + "#" + state],
    { stdio: "ignore", timeout: 60000 });
  waitForFile(file);
  console.log("wrote", path.relative(ROOT, file));
}
// The setup page in Arabic, with a tiny chrome.* stub so it runs outside the extension.
for (const dir of ["setup", "install"]) fs.cpSync(path.join(ROOT, "extension", dir), path.join(WORK, dir), { recursive: true });
const welcome = path.join(WORK, "setup", "index.html");
const stubSetup = "<script>window.chrome={runtime:{id:'" + "a".repeat(32) + "',sendMessage:async()=>({}),getURL:(p)=>p," +
  "connectNative:()=>({onMessage:{addListener(){}},onDisconnect:{addListener(){}},postMessage(){},disconnect(){}})},tabs:{create(){}}," +
  "storage:{local:{get:(k,cb)=>cb({welcomeLang:'ar'}),set(){}},sync:{get:(k,cb)=>cb({profile:{}}),set:(v,cb)=>cb&&cb()}}};</script>";
fs.writeFileSync(welcome, fs.readFileSync(welcome, "utf8").replace("<head>", "<head>" + stubSetup));
const arFile = path.join(out, "welcome-ar.png");
fs.rmSync(arFile, { force: true });
execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
  "--force-device-scale-factor=1", "--user-data-dir=" + path.join(WORK, "profile"), "--window-size=1100,760",
  "--virtual-time-budget=3000", "--screenshot=" + arFile, "file:///" + welcome.replace(/\\/g, "/") + "#ai"],
  { stdio: "ignore", timeout: 60000 });
waitForFile(arFile);
console.log("wrote", path.relative(ROOT, arFile));

// Store pictures that already show real screens.
for (const name of ["2-criteria-examiner", "3-video-transcripts", "4-semester-plan"]) {
  fs.copyFileSync(path.join(ROOT, "docs", "store", name + ".png"), path.join(out, name + ".png"));
}
try { fs.rmSync(WORK, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {} // Windows can still hold the browser profile
