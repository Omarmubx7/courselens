// Time of the "Summary ... Full text" clean-up in lib/bundle.js on long lines
// (PDF pages arrive as one line each).
//   node tools/sim/regex.js
const RE = /(\S[^|\n]{30,}?) \.\.\. +(?=\1)/g; // copy of extension/lib/bundle.js
let seed = 7;
const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
const word = () => Array.from({ length: 2 + rnd(8) }, () => String.fromCharCode(97 + rnd(26))).join("");
const line = (chars) => { let s = ""; while (s.length < chars) s += word() + " "; return s; };
const rows = [];
for (const kb of [1, 3, 8, 20]) {
  const s = line(kb * 1024);
  const t = process.hrtime.bigint();
  s.replace(RE, "");
  rows.push({ lineKB: kb, msPerLine: Math.round(Number(process.hrtime.bigint() - t) / 1e6) });
}
console.table(rows);
