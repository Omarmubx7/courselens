// Original sound effects, synthesized from math. No samples, no third-party audio.
// Run from promo/courselens: node build/make-sfx.mjs  (then build/finish-sfx.sh converts to mp3)
import fs from "node:fs";

const SR = 44100;
let seed = 1234567;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
const TAU = Math.PI * 2;

// one-pole filters
function lp(x, fc) { const a = 1 - Math.exp(-TAU * fc / SR); let y = 0; return x.map(v => (y += a * (v - y))); }
function hp(x, fc) { const l = lp(x, fc); return x.map((v, i) => v - l[i]); }
function lpSweep(x, f0, f1) { let y = 0; return x.map((v, i) => { const f = f0 + (f1 - f0) * (i / x.length); const a = 1 - Math.exp(-TAU * f / SR); return (y += a * (v - y)); }); }
const noise = (sec) => buf(sec).map(() => rnd());
const env = (n, a, d) => { // attack seconds, exponential decay time constant
  return (i) => { const t = i / SR; return (t < a ? t / a : 1) * Math.exp(-Math.max(0, t - a) / d); };
};
function mixInto(dst, src, at, gain = 1) {
  const o = Math.round(at * SR);
  for (let i = 0; i < src.length && o + i < dst.length; i++) dst[o + i] += src[i] * gain;
}
function norm(x, peak) { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map(v => v / m * peak); }
function fade(x, ms = 8) { const n = Math.round(ms / 1000 * SR); for (let i = 0; i < n && i < x.length; i++) { x[i] *= i / n; x[x.length - 1 - i] *= i / n; } return x; }

// --- voices ---
function tick(f = 2400, peak = 0.5) {
  const x = buf(0.06); const e = env(x.length, 0.0008, 0.008);
  const n = hp(noise(0.06), 1800);
  for (let i = 0; i < x.length; i++) x[i] = (n[i] * 0.6 + Math.sin(TAU * f * i / SR) * 0.7) * e(i);
  return norm(fade(x, 2), peak);
}
function pop(f = 520, peak = 0.5) {
  const x = buf(0.18);
  for (let i = 0; i < x.length; i++) { const t = i / SR; const fi = f * (1 + 0.5 * Math.exp(-t / 0.025)); x[i] = Math.sin(TAU * fi * t) * Math.exp(-t / 0.05) * Math.min(1, t / 0.002); }
  return norm(fade(x, 3), peak);
}
function click(peak = 0.6) {
  const x = buf(0.12);
  const a = lp(hp(noise(0.12), 1200), 3500);
  for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = (a[i] * Math.exp(-t / 0.006) + Math.sin(TAU * 1100 * t) * Math.exp(-t / 0.01) * 0.5) * Math.min(1, t / 0.0005); }
  const y = buf(0.12); mixInto(y, x, 0); mixInto(y, x.map(v => v * 0.6), 0.045);
  return norm(fade(y, 2), peak);
}
function bell(f = 880, sec = 2.4, peak = 0.5) {
  const x = buf(sec); const parts = [[1, 1, 1.4], [2.01, 0.5, 0.9], [2.76, 0.35, 0.6], [4.07, 0.2, 0.4], [5.4, 0.12, 0.25]];
  for (const [m, g, d] of parts) for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] += Math.sin(TAU * f * m * t) * g * Math.exp(-t / d) * Math.min(1, t / 0.003); }
  return norm(fade(x, 4), peak);
}
function whoosh(sec = 0.8, peak = 0.5, up = true) {
  const n = noise(sec); const y = up ? lpSweep(n, 200, 2600) : lpSweep(n, 2600, 200);
  const z = y.map((v, i) => { const u = i / y.length; return v * Math.sin(Math.PI * Math.pow(u, up ? 0.8 : 1.25)); });
  return norm(fade(z, 20), peak);
}
function riser(sec = 0.8, peak = 0.5) {
  const n = lpSweep(noise(sec), 200, 3000); const x = buf(sec);
  for (let i = 0; i < x.length; i++) { const t = i / SR, u = t / sec; x[i] = (n[i] * 0.7 + Math.sin(TAU * (120 + 400 * u * u) * t) * 0.35) * u * u; }
  return norm(fade(x, 6), peak);
}
function boom(sec = 2.0, peak = 0.7) {
  const x = buf(sec); const n = lp(noise(sec), 180);
  for (let i = 0; i < x.length; i++) { const t = i / SR; const f = 28 + 62 * Math.exp(-t / 0.12); x[i] = Math.sin(TAU * f * t) * Math.exp(-t / 0.55) * Math.min(1, t / 0.004) + n[i] * 1.8 * Math.exp(-t / 0.12); }
  return norm(fade(x, 4), peak);
}
function thud(peak = 0.5) {
  const x = buf(0.6);
  for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] = Math.sin(TAU * (48 + 40 * Math.exp(-t / 0.04)) * t) * Math.exp(-t / 0.13) * Math.min(1, t / 0.003); }
  return norm(fade(x, 3), peak);
}
function shimmer(sec = 2.8, peak = 0.3) {
  const x = buf(sec);
  for (const f of [880, 1175, 1568, 2093]) for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] += Math.sin(TAU * f * t + Math.sin(TAU * 5 * t) * 0.3) * Math.exp(-t / 0.9) * (1 - Math.exp(-t / 0.05)); }
  return norm(fade(x, 10), peak);
}
function pad(sec = 32, peak = 0.12) {
  const x = buf(sec); const chord = [55, 82.41, 110, 164.81, 220];
  for (const [k, f] of chord.entries()) for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] += Math.sin(TAU * f * t + Math.sin(TAU * (0.07 + k * 0.013) * t) * 0.6) * (0.6 + 0.4 * Math.sin(TAU * (0.05 + k * 0.021) * t + k)) / (1 + k * 0.5); }
  const y = lp(x, 900);
  for (let i = 0; i < y.length; i++) { const t = i / SR; y[i] *= Math.min(1, t / 3) * Math.min(1, (sec - t) / 2.5); }
  return norm(y, peak);
}

// --- sound effect files, each placed in the film at the time noted ---
const out = {};
const mk = (name, sec, parts) => { const x = buf(sec); for (const [at, s, g] of parts) mixInto(x, s, at, g ?? 1); out[name] = x; };

mk("dead", 0.9, [[0, thud(0.7)], [0.02, lp(noise(0.3), 400).map(v => v * 0.15)]]);                      // @0.10 the eye is shut
mk("open", 3.0, [[0, riser(0.7, 0.45)], [0.7, bell(330, 2.3, 0.55)], [0.7, shimmer(2.3, 0.07)]]);       // @1.90 it opens, hit at 2.60
{ // counter ticks follow the on-screen count exactly: count = 100*u^2, u=(t-5)/6
  const x = buf(6.2);
  for (let n = 3; n <= 100; n += 3) { const u = Math.sqrt(n / 100); const at = 6.0 * u; mixInto(x, tick(620 + 640 * u, 0.3 + 0.3 * u), at); }
  out.counter = x;                                                                                     // @5.00
}
mk("gone", 2.0, [[0.15, boom(1.8, 0.8)], [0.15, whoosh(0.5, 0.2, false)]]);                            // @10.85 time is gone, boom at 11.00
mk("press", 0.3, [[0, click(0.7)]]);                                                                   // @11.95 button press
mk("scan", 1.4, [[0, whoosh(1.2, 0.4, true)]]);                                                        // @12.60 the eye reads
mk("pops", 1.0, [[0.1, pop(330, 0.45)], [0.4, pop(390, 0.45)], [0.7, pop(465, 0.45)]]);                   // @13.10 pages, files, videos land
mk("merge", 0.9, [[0, whoosh(0.8, 0.45, false)], [0.55, pop(300, 0.3)]]);                              // @14.70 collapse into one prompt
mk("prompt", 2.5, [[0, bell(494, 2.2, 0.5)], [0.05, shimmer(2.2, 0.08)]]);                              // @15.50 prompt appears
mk("ai", 1.6, [[0, whoosh(0.5, 0.35, true)], [0.6, pop(350, 0.4)], [0.8, pop(420, 0.4)], [1.0, pop(320, 0.45)]]); // @16.60 any AI
mk("privacy", 2.2, [[0.1, tick(700, 0.32)], [0.2, tick(700, 0.32)], [0.3, tick(700, 0.32)], [0.4, tick(700, 0.32)], [0.5, tick(700, 0.32)], [1.1, thud(0.55)], [1.1, click(0.35)], [1.7, pop(420, 0.3)]]); // @19.10
mk("moodle", 0.7, [[0, whoosh(0.6, 0.35, true)]]);                                                     // @22.75
mk("pills", 2.6, [[0, pop(320, 0.45)], [1.1, pop(380, 0.45)], [2.0, pop(470, 0.5)]]);                   // @24.90
mk("end", 3.8, [[0, boom(2.2, 0.7)], [0.05, riser(0.0001, 0)], [0.6, bell(392, 3.0, 0.45)], [0.6, shimmer(3.0, 0.08)]]); // @28.35
out.pad = pad(32, 0.12);                                                                               // @0 quiet bed

fs.mkdirSync("assets/sfx/cl", { recursive: true });
for (let [name, x] of Object.entries(out)) {
  const pcm = Buffer.alloc(x.length * 2);
  for (let i = 0; i < x.length; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * 32767))), i * 2);
  const h = Buffer.alloc(44); h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  if (name !== "pad") x = lp(x, 3800);
  fs.writeFileSync(`assets/sfx/cl/${name}.wav`, Buffer.concat([h, pcm]));
  console.log(name, (x.length / SR).toFixed(2) + "s");
}
