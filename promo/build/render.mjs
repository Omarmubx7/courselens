// Offline renderer: loads a cut straight from disk (no local web server), seeks the
// paused timeline frame by frame, and muxes the audio with ffmpeg. Used because
// `hyperframes render` needs the headless browser to reach 127.0.0.1.
//
//   node build/render.mjs en                       -> out/htu-bridge-promo-en.mp4
//   node build/render.mjs en --stills 2.6,16 DIR   -> PNG frames for review
//
// Env: PUPPETEER_CORE (folder of the puppeteer-core package), CHROME (browser exe).
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const [lang, mode, times, stillDir] = process.argv.slice(2);
const FPS = 30;
const { default: puppeteer } = await import(
  pathToFileURL(join(process.env.PUPPETEER_CORE, "lib/puppeteer/puppeteer-core.js")).href
);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME,
  pipe: true,
  headless: "shell",
  args: ["--allow-file-access-from-files", "--hide-scrollbars", "--font-render-hinting=none"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920 });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.evaluateOnNewDocument(() => { window.__timelines = {}; });
await page.goto(pathToFileURL(join(root, lang, "index.html")).href, { waitUntil: "load" });
await page.evaluate(async () => {
  await Promise.all([...document.fonts].map((f) => f.load()));
  await Promise.all([...document.images].map((i) => i.decode()));
  window.__seek = (t) => {
    window.__timelines.main.totalTime(t, false);
    for (const el of document.querySelectorAll("#root [data-start]:not(audio)")) {
      const a = +el.dataset.start;
      el.style.visibility = t >= a && t < a + +el.dataset.duration ? "visible" : "hidden";
    }
  };
});
if (errors.length) throw new Error(errors.join("\n"));

const frame = async (t, opts) => {
  await page.evaluate((x) => window.__seek(x), t);
  return page.screenshot(opts);
};

if (mode === "--stills") {
  mkdirSync(stillDir, { recursive: true });
  for (const t of times.split(",").map(Number)) {
    await frame(t, { path: join(stillDir, `${lang}-${t}.png`) });
  }
  await browser.close();
} else {
  const duration = await page.evaluate(() => +document.getElementById("root").dataset.duration);
  const audio = await page.evaluate(() =>
    [...document.querySelectorAll("audio")].map((a) => ({
      src: a.getAttribute("src"), start: +a.dataset.start, dur: +a.dataset.duration, vol: +a.dataset.volume,
    }))
  );
  const outDir = join(root, "out");
  mkdirSync(outDir, { recursive: true });
  const silent = join(outDir, `.${lang}-silent.mp4`);
  const out = join(outDir, `htu-bridge-promo-${lang}.mp4`);

  const enc = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS),
    "-i", "-", "-vf", "scale=out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "slow",
    "-crf", "17", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", silent],
    { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((res, rej) => enc.on("close", (c) => (c ? rej(new Error("ffmpeg " + c)) : res())));
  for (let i = 0; i < duration * FPS; i++) {
    const png = await frame(i / FPS, { type: "png", optimizeForSpeed: true });
    if (!enc.stdin.write(png)) await new Promise((r) => enc.stdin.once("drain", r));
  }
  enc.stdin.end();
  await done;
  await browser.close();
  if (errors.length) throw new Error(errors.join("\n"));

  // Mix: each clip trimmed, levelled and delayed; then loudness to social-video level.
  const inputs = audio.flatMap((a) => ["-i", join(root, lang, a.src)]);
  const chains = audio.map((a, i) =>
    `[${i + 1}:a]atrim=0:${a.dur},aresample=48000,volume=${a.vol},adelay=${Math.round(a.start * 1000)}:all=1[a${i}]`);
  // Music and effects duck under the voice, so every word stays clear on a phone speaker.
  const isVoice = (a) => a.src.includes("/voice/");
  const bus = (keep, name) => {
    const ids = audio.flatMap((a, i) => (keep(a) ? [`[a${i}]`] : []));
    return `${ids.join("")}amix=inputs=${ids.length}:normalize=0,apad,atrim=0:${duration}[${name}]`;
  };
  const mix = [bus(isVoice, "vo"), bus((a) => !isVoice(a), "bed"), "[vo]asplit[vo1][key]",
    "[bed][key]sidechaincompress=threshold=0.03:ratio=5:attack=15:release=280[duck]",
    `[vo1][duck]amix=inputs=2:normalize=0,afade=t=out:st=${duration - 0.5}:d=0.5,loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[mix]`].join(";");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", silent, ...inputs,
    "-filter_complex", [...chains, mix].join(";"), "-map", "0:v", "-map", "[mix]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", String(duration), "-movflags", "+faststart", out],
    { stdio: "inherit" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "2.6", "-i", out, "-frames:v", "1",
    join(outDir, `htu-bridge-poster-${lang}.png`)]);
  (await import("node:fs")).rmSync(silent);
  console.log("wrote", out);
}
