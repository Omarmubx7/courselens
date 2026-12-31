// Simulates lib/terms.js on 50 courses it was not built from:
//   node tools/sim/terms.js <study-file.md> [...more]
// The study files supply realistic slide vocabulary (to make each course's word
// list as crowded as a real one) and real Arabic sentences that must not change.
const fs = require("fs");
const path = require("path");
const T = require("../../extension/lib/terms.js");

const courses = fs.readFileSync(path.join(__dirname, "terms-courses.txt"), "utf8").split(/\r?\n/)
  .filter((l) => l && !l.startsWith("#"))
  .map((l) => { const [name, list] = l.split("|"); return { name, pairs: list.split(",").map((p) => p.split("=")) }; });

const files = process.argv.slice(2).map((f) => fs.readFileSync(f, "utf8").replace(/\r/g, ""));
const transcript = /(#### Transcript[^\n(]*\(([^)]*)\)\n)([\s\S]*?)(?=\n#{1,6} |$)/g;
const slides = files.map((s) => s.replace(transcript, "")).join("\n");
const pool = [...new Set(slides.match(/(?<![A-Za-z])[A-Za-z]{4,}(?![A-Za-z])/g) || [])];
// Human-made captions: real Arabic with English already in Latin letters.
const arabic = files.flatMap((s) => [...s.matchAll(transcript)].filter((m) => /captions/.test(m[2])).map((m) => m[3])).join(" ");
const arabicWords = arabic.match(/[ء-ي]+/g) || [];

let seed = 7;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
const rows = [];
const falseHits = new Map();
for (const c of courses) {
  // The course's own terms, repeated as slides do, among 900 other words.
  const terms = c.pairs.map(([en]) => en);
  const filler = Array.from({ length: 900 }, () => pool[random(pool.length)] || "").join(" ");
  const g = T.glossary([...terms, ...terms, ...terms, ...terms, filler, filler].join(" "));
  let right = 0, wrong = 0, missed = 0;
  const bad = [];
  for (const [en, ar] of c.pairs) {
    for (const spoken of [ar, "ال" + ar]) {
      const out = T.restore(spoken, g).replace(/^ال/, "");
      if (out.replace(/s$/, "") === en.replace(/s$/, "")) right++;
      else if (/[a-z]/.test(out)) { wrong++; bad.push(ar + ">" + out); }
      else { missed++; bad.push(ar + " (" + en + ") missed"); }
    }
  }
  const before = arabic.split(/\s+/);
  const after = T.restore(arabic, g).split(/\s+/);
  let changed = 0;
  before.forEach((w, i) => { if (w !== after[i]) { changed++; const k = w + ">" + after[i]; falseHits.set(k, (falseHits.get(k) || 0) + 1); } });
  rows.push({ name: c.name, right, wrong, missed, total: c.pairs.length * 2, per1000: arabicWords.length ? (changed * 1000) / arabicWords.length : 0, bad });
}

const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
const pct = (n) => ((100 * n) / sum("total")).toFixed(1) + "%";
console.log("courses", rows.length, "| spoken terms", sum("total"), "| real Arabic words per course", arabicWords.length);
console.log("restored right", pct(sum("right")), "| left in Arabic", pct(sum("missed")), "| wrong word", pct(sum("wrong")));
const fp = rows.map((r) => r.per1000).sort((a, b) => a - b);
console.log("real Arabic words changed per 1000: median", fp[fp.length >> 1].toFixed(1), "| worst", fp[fp.length - 1].toFixed(1));
const rate = (r) => r.right / r.total;
rows.sort((a, b) => rate(a) - rate(b));
console.log("weakest:", rows.slice(0, 8).map((r) => r.name + " " + Math.round(100 * rate(r)) + "%").join(", "));
console.log("strongest:", rows.slice(-5).map((r) => r.name + " " + Math.round(100 * rate(r)) + "%").join(", "));
console.log("common real-Arabic mistakes:", [...falseHits].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => k + " x" + n).join(" | "));
console.log("term failures (sample):", [...new Set(rows.flatMap((r) => r.bad))].filter((x, i) => i % 4 === 0).slice(0, 60).join(" | "));
