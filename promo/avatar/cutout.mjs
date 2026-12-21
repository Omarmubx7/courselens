// Removes the flat light-grey background: flood fill from the top and side edges, then soften the rim.
import { execFileSync } from "node:child_process";
const [,, input, output] = process.argv, W = 1280, H = 720;
const px = execFileSync("ffmpeg", ["-v", "error", "-i", input, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1e8 });
const bg = [px[0], px[1], px[2]];
const dist = (i) => Math.max(...bg.map((c, k) => Math.abs(px[i * 4 + k] - c)));
const out = new Uint8Array(W * H), stack = [];
const push = (x, y) => { const i = y * W + x; if (x >= 0 && x < W && y >= 0 && y < H && !out[i] && dist(i) < 22) { out[i] = 1; stack.push(i); } };
for (let x = 0; x < W; x++) push(x, 0);
for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
for (let x = 0; x < W; x++) push(x, H - 1);
while (stack.length) { const i = stack.pop(), x = i % W, y = (i / W) | 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
for (let i = 0; i < W * H; i++) {
  if (out[i]) { px[i * 4 + 3] = 0; continue; }
  const x = i % W;
  const rim = (x > 0 && out[i - 1]) || (x < W - 1 && out[i + 1]) || out[i - W] || out[i + W];
  if (rim) px[i * 4 + 3] = 150;
}
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-i", "-", "-frames:v", "1", output], { input: px });
