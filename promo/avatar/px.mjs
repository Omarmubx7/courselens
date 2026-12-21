// Turns the 8 s lip-sync test clip into reusable pieces and picks a mouth for every frame of the whole voice.
// Out: assets/px-base.png, px-mouths.png + px-eyes.png (sprite strips), px-track.json. Needs the clip's frames in argv[2].
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const dir = process.argv[2], W = 640, FPS = 24, LAG = 0.2;   // the clip's sound runs 0.2 s after the original
const MOUTH = { x: 224, y: 368, w: 184, h: 120 }, EYES = { x: 180, y: 222, w: 280, h: 122 };
const run = (args, input) => execFileSync("ffmpeg", ["-v", "error", ...args], { input, maxBuffer: 1e9 });
const all = run(["-i", `${dir}/%03d.png`, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
const size = W * W * 4, frames = Array.from({ length: all.length / size }, (_, i) => all.subarray(i * size, (i + 1) * size));
const base = frames[0];

// line every frame up with the first one, using the nose and glasses bridge
const shift = frames.map((f) => {
  let best = [Infinity, 0, 0];
  for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
    let s = 0;
    for (let y = 262; y < 362; y += 3) for (let x = 270; x < 362; x += 3) s += Math.abs(base[(y * W + x) * 4 + 1] - f[((y + dy) * W + x + dx) * 4 + 1]);
    if (s < best[0]) best = [s, dx, dy];
  }
  return [best[1], best[2]];
});
const crop = (i, r) => {
  const out = Buffer.alloc(r.w * r.h * 4), [dx, dy] = shift[i];
  for (let y = 0; y < r.h; y++) frames[i].copy(out, y * r.w * 4, ((r.y + y + dy) * W + r.x + dx) * 4, ((r.y + y + dy) * W + r.x + dx + r.w) * 4);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) out[(y * r.w + x) * 4 + 3] = Math.min(255, Math.round(255 * Math.min(x, y, r.w - 1 - x, r.h - 1 - y) / 12));   // soft edge
  return out;
};
const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 8) s += Math.abs(a[i] - b[i]); return s / (a.length / 8); };
const mouths = frames.map((_, i) => crop(i, MOUTH));

// sound features: loudness in six frequency bands, one set per video frame
const features = (file, delay) => {
  const pcm = run(["-i", file, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"]);
  const sample = (i) => (i >= 0 && i * 2 + 1 < pcm.length ? pcm.readInt16LE(i * 2) / 32768 : 0);
  const bands = [[100, 300], [300, 600], [600, 1100], [1100, 1900], [1900, 3200], [3200, 6000]], N = 800;
  return (n) => Array.from({ length: n }, (_, f) => {
    const start = Math.round((f / FPS - delay) * 16000) - 80, x = Array.from({ length: N }, (_, k) => sample(start + k) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / N)));
    return bands.map(([lo, hi]) => {
      let e = 0;
      for (let hz = lo; hz < hi; hz += 40) { let re = 0, im = 0; const w = (2 * Math.PI * hz) / 16000; for (let k = 0; k < N; k++) { re += x[k] * Math.cos(w * k); im += x[k] * Math.sin(w * k); } e += re * re + im * im; }
      return Math.log10(e + 1e-3);
    });
  });
};
const clip = features("audio/talktest.mp3", LAG)(frames.length);
const total = Math.ceil(35.7 * FPS), voice = features("audio/voice.mp3", 0)(total);
const quiet = (v) => Math.max(...v) < -1;   // all bands near silence
let rest = 0;
clip.forEach((v, i) => { if (i < 24 && diff(mouths[i], mouths[0]) < 4) rest = i; });

// best path: the mouth whose sound is closest, while staying smooth
const n = frames.length, jump = mouths.map((a) => mouths.map((b) => diff(a, b)));
let cost = new Float64Array(n); const from = [];
for (let t = 0; t < total; t++) {
  const next = new Float64Array(n), back = new Int16Array(n), silent = quiet(voice[t]);
  for (let j = 0; j < n; j++) {
    let best = Infinity, arg = 0;
    for (let i = 0; i < n; i++) { const c = cost[i] + (j === i + 1 ? 0 : jump[i][j] * 0.12 + (j === i ? 0.05 : 0.25)); if (t === 0 || c < best) { best = t ? c : 0; arg = i; if (!t) break; } }
    const match = silent ? jump[j][rest] * 0.4 : voice[t].reduce((s, v, k) => s + Math.abs(v - clip[j][k]), 0) / 3;
    next[j] = best + match; back[j] = arg;
  }
  cost = next; from.push(back);
}
const track = new Array(total);
let j = cost.indexOf(Math.min(...cost));
for (let t = total - 1; t >= 0; t--) { track[t] = j; j = from[t][j]; }

// keep only the mouths that are used, as one strip
const used = [...new Set(track)].sort((a, b) => a - b);
const COLS = 12;   // a grid, not one long strip: very wide images fail to load
const strip = (crops, r, file) => {
  const cols = Math.min(COLS, crops.length), rows = Math.ceil(crops.length / cols), out = Buffer.alloc(r.w * cols * r.h * rows * 4);
  crops.forEach((c, i) => { for (let y = 0; y < r.h; y++) c.copy(out, ((Math.floor(i / cols) * r.h + y) * r.w * cols + (i % cols) * r.w) * 4, y * r.w * 4, (y + 1) * r.w * 4); });
  run(["-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${r.w * cols}x${r.h * rows}`, "-i", "-", "-frames:v", "1", file], out);
};
strip(used.map((i) => mouths[i]), MOUTH, "assets/px-mouths.png");

// blink: the frames whose eyes differ most from the open-eyed first frame, around the most closed one
const open = crop(0, EYES), eyeDiff = frames.map((_, i) => diff(crop(i, EYES), open));
const peak = eyeDiff.indexOf(Math.max(...eyeDiff));
strip([peak - 2, peak, peak + 2].map((i) => crop(i, EYES)), EYES, "assets/px-eyes.png");

// cut the first frame out of its green screen
const px = Buffer.from(base), gone = new Uint8Array(W * W), stack = [];
const green = (i) => px[i * 4 + 1] > 90 && px[i * 4 + 1] > px[i * 4] * 1.5 && px[i * 4 + 1] > px[i * 4 + 2] * 1.3;
const push = (x, y) => { const i = y * W + x; if (x >= 0 && x < W && y >= 0 && y < W && !gone[i] && green(i)) { gone[i] = 1; stack.push(i); } };
for (let k = 0; k < W; k++) { push(k, 0); push(0, k); push(W - 1, k); }
while (stack.length) { const i = stack.pop(), x = i % W, y = (i / W) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
for (let i = 0; i < W * W; i++) {
  if (gone[i]) px[i * 4 + 3] = 0;
  else if (gone[i - 1] || gone[i + 1] || gone[i - W] || gone[i + W]) px[i * 4 + 1] = Math.min(px[i * 4 + 1], Math.max(px[i * 4], px[i * 4 + 2]));   // no green rim
}
run(["-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${W}`, "-i", "-", "-frames:v", "1", "assets/px-base.png"], px);

writeFileSync("assets/px-track.json", JSON.stringify({ fps: FPS, size: W, mouth: MOUTH, eyes: EYES, count: used.length, cols: COLS, track: track.map((i) => used.indexOf(i)) }));
console.log("frames", n, "mouths used", used.length, "rest", rest, "blink frame", peak, "max shift", Math.max(...shift.flat().map(Math.abs)));
