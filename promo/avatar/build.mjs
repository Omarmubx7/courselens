// Generates index.html: 12 fast scenes, lip-sync from the voice level, word-by-word Arabic captions.
import { writeFileSync, readFileSync } from "node:fs";

const DUR = 37.2, INK = "#17141a", RED = "#e0262f";

// the pixel character: base picture, mouth and eye pieces, and which mouth to show on each frame (px.mjs)
const P = JSON.parse(readFileSync("assets/px-track.json", "utf8")), M = P.mouth, E = P.eyes, ROWS = Math.ceil(P.count / P.cols);

// phrases: [start, end, text] taken from the pauses in the voice file
const phrases = [
  [0.05, 1.94, "فتحت الإي آي|تسأله عن امتحانك؟"],
  [2.25, 3.69, "ما بيعرف إشي|عن مادتك"],
  [3.9, 5.0, "ولا عن الكورس تبعك"],
  [5.45, 9.8, "فبتصير تنسخ|صفحة صفحة|وترفع PDF|ورا PDF..."],
  [10.09, 10.76, "وبالآخر"],
  [11.0, 12.84, "خلص!|وصلت لحد الملفات"],
  [13.19, 17.03, "أو بيقرا شوي|وبيضيّع الباقي|لأنه نسي|أول الحكي"],
  [17.33, 18.03, "يا زلمة!"],
  [18.33, 19.09, "لقيت المشكلة"],
  [19.41, 20.43, "الإي آي أعمى"],
  [20.71, 21.34, "ما بيشوف"],
  [21.63, 22.6, "فعملتله عيون"],
  [22.87, 24.0, "اسمها CourseLens"],
  [24.23, 27.19, "بكبسة وحدة|بتجمعلك المساق كله"],
  [27.47, 31.0, "بتحطه بأي إي آي|بدك إياه|وبصير يدرّسك|من مادتك إنت"],
  [31.32, 33.47, "ابعته لصاحبك|اللي لسا بيستعمل|الإي آي"],
  [33.66, 35.5, "كأنه رجل كهف!"],
];
const chunks = [];
for (const [a, b, text] of phrases) {
  const parts = text.split("|"), total = parts.join(" ").replace(/ /g, "").length;
  let t = a;
  for (const p of parts) {
    const words = p.split(" "), w = words.map((x) => { const d = ((b - a) * x.length) / total; const r = [x, t, d]; t += d; return r; });
    chunks.push({ from: w[0][1], to: t, words: w });
  }
}

// pixel character; pieces are placed in percentages of the 640px source so any size lines up
const pc = (v) => ((v / P.size) * 100).toFixed(3) + "%";
const piece = (cls, r, file, cols, rows, extra = "") => `<div class="${cls}" style="position:absolute;left:${pc(r.x)};top:${pc(r.y)};width:${pc(r.w)};height:${pc(r.h)};background:url(assets/${file}) 0 0/${cols * 100}% ${rows * 100}%;${extra}"></div>`;
const av = (mood, x, y, w, id = "") => { const nw = Math.round(w * 1.08);
  return `<div ${id ? `id="${id}"` : ""} class="av" style="left:${Math.round(x + w / 2 - nw / 2)}px;top:${Math.round(y + 0.06 * w)}px;width:${nw}px;height:${nw}px"><img src="assets/px-base.png" alt="" style="width:100%;display:block">${piece("mo", M, "px-mouths.png", P.cols, ROWS)}${piece("ey", E, "px-eyes.png", 3, 1, "opacity:0")}</div>`; };
const eye = (cls, w, open = true) => `<svg class="${cls}" viewBox="0 0 400 220" width="${w}">${open
  ? `<path d="M10 110Q200 -70 390 110Q200 290 10 110Z" fill="#fff" stroke="${INK}" stroke-width="12"/><circle class="iris" cx="200" cy="110" r="64" fill="${RED}"/><circle cx="200" cy="110" r="28" fill="${INK}"/><circle cx="222" cy="88" r="11" fill="#fff"/>`
  : `<path d="M20 90Q200 200 380 90M80 130l-20 30M200 148v40M320 130l20 30" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/>`}</svg>`;
const bot = (x, y, open) => `<div class="bot" style="left:${x}px;top:${y}px">${eye("", 320, open)}<b>AI</b></div>`;
const paper = (i, label) => `<div class="paper p${i}" data-layout-allow-safe-zone data-layout-allow-occlusion><i></i><i></i><i></i><em data-layout-allow-safe-zone data-layout-allow-occlusion>${label}</em></div>`;
const big = (txt, top, size, color = INK, id = "") => `<div ${id ? `id="${id}"` : ""} class="big" style="top:${top}px;font-size:${size}px;color:${color}">${txt}</div>`;

const caveman = `<svg id="cave" viewBox="0 0 900 900" width="900" style="position:absolute;left:90px;top:420px;overflow:visible" stroke="${INK}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round">
<path d="M180 900Q190 600 330 560L450 640L560 545Q700 600 720 900Z" fill="#e3a23c"/>
<g fill="#6a3f17" stroke="none"><circle cx="300" cy="720" r="30"/><circle cx="460" cy="790" r="38"/><circle cx="610" cy="690" r="26"/><circle cx="360" cy="850" r="22"/></g>
<path d="M230 360Q150 130 330 140Q380 40 480 120Q610 60 640 190Q740 230 660 370L690 520L600 470Q560 610 450 610Q330 610 290 470L200 520Z" fill="#3a2417"/>
<path d="M310 260Q450 190 590 260L580 440Q540 540 450 540Q360 540 320 440Z" fill="#d9a074"/>
<path d="M330 300Q390 265 450 300Q510 265 570 300" fill="none" stroke-width="30"/>
<circle cx="392" cy="350" r="15" fill="${INK}"/><circle cx="508" cy="350" r="15" fill="${INK}"/><path d="M450 355Q415 420 470 420" fill="none"/>
<path d="M370 465Q450 440 530 465Q500 520 450 520Q400 520 370 465Z" fill="#6b1d26"/><path d="M400 462l15 22l18-24M470 460l15 24l15-20" fill="#fff"/>
<g id="bone"><path d="M640 640L800 360" fill="none" stroke="${INK}" stroke-width="72"/><path d="M640 640L800 360" fill="none" stroke="#f4ead2" stroke-width="52"/><g fill="#f4ead2"><circle cx="785" cy="335" r="42"/><circle cx="838" cy="372" r="42"/></g><circle cx="645" cy="640" r="55" fill="#d9a074"/></g>
<g id="laptop"><path d="M610 820h260l30 50h-320z" fill="#8c8c98"/><path d="M640 660h210v160h-210z" fill="#2a2a33"/><path d="M700 690l40 50l-30 20l50 45" fill="none" stroke="#fff" stroke-width="8"/></g></svg>`;

// [start, end, background, inner html]
const scenes = [
  [0, 2.12, "#f2f3f5", `${big("امتحانك بكرا؟", 265, 120)}${av("talk", 40, 380, 1000, "a1")}`],
  [2.12, 5.22, "#17141a", `${bot(330, 280, false)}<div class="q" style="left:250px;top:200px">؟</div><div class="q" style="left:750px;top:260px">؟</div><div class="q" style="left:520px;top:220px">؟</div>${av("shock", 240, 700, 600)}`],
  [5.22, 9.95, "#f2f3f5", `${av("talk", 190, 470, 700)}${Array.from({ length: 12 }, (_, i) => paper(i, i < 5 ? "صفحة" : "PDF")).join("")}<div id="count" class="big" style="top:250px;font-size:200px;color:${RED}">1</div>`],
  [9.95, 13.05, RED, `<div id="limit" class="card"><b>!</b><span>Limit reached</span><small>وصلت لحد الملفات</small></div>${av("shock", 270, 765, 540)}`],
  [13.05, 17.2, "#f2f3f5", `${bot(330, 560, true)}${Array.from({ length: 8 }, (_, i) => paper(i, "...")).join("")}${big("نسي!", 260, 190, RED, "forgot")}${av("talk", 30, 930, 360)}`],
  [17.2, 21.5, "#0b0a0d", `${av("shock", 220, 135, 640, "a6")}${big("أعمى", 850, 300, RED, "blind")}`],
  [21.5, 24.12, "#f2f3f5", `<div id="bigeye">${eye("", 860)}</div>${big("CourseLens", 700, 150, INK, "cl")}${av("happy", 350, 885, 380)}`],
  [24.12, 27.35, "#17141a", `<div id="btn">اجمع المساق</div>${["صفحات", "ملفات", "فيديوهات", "واجبات", "مواعيد", "محاضرات"].map((t, i) => `<div class="tag t${i}">${t}</div>`).join("")}${av("happy", 270, 780, 540)}`],
  [27.35, 29.25, "#f2f3f5", `${[["ChatGPT-Logo", "ChatGPT"], ["claude", "Claude"], ["Google_Gemini_icon_2025", "Gemini"]].map(([f, n], i) => `<div class="ai" style="left:${70 + i * 345}px"><img src="assets/logo/${f}.svg" alt=""><span>${n}</span></div>`).join("")}${av("talk", 190, 640, 700)}`],
  [29.25, 31.18, RED, `${bot(330, 300, true)}<svg id="specs" viewBox="0 0 340 100" width="390" style="position:absolute;left:345px;top:352px" fill="none" stroke="${INK}" stroke-width="16"><path d="M15 50a75 45 0 1 0 150 0a75 45 0 1 0 -150 0M175 50a75 45 0 1 0 150 0a75 45 0 1 0 -150 0"/></svg>${av("happy", 240, 720, 600)}`],
  [31.18, 33.6, "#f2f3f5", `${av("talk", 40, 330, 1000, "a11")}<div id="send">ابعتها لصاحبك</div>`],
  [33.6, 35.55, "#f6dfae", `${caveman}`],
  [35.55, DUR, "#f2f3f5", `<img id="logo" src="assets/logo/courselens-eye.svg" alt="">${big("CourseLens", 880, 160)}${big("خلّي الإي آي يشوف مساقك", 1110, 66)}`],
];

const sfx = [["dead", 2.12, 0.9], ["pops", 5.4, 1.0], ["pops", 7.4, 1.0], ["gone", 9.95, 2.0], ["dead", 17.2, 0.9], ["open", 21.5, 3.0], ["press", 24.3, 0.3], ["merge", 24.7, 0.9], ["ai", 27.35, 1.6], ["prompt", 29.25, 1.9], ["press", 34.2, 0.3], ["press", 34.8, 0.3], ["end", 35.45, 1.7]];
const audio = [`<audio id="voice" src="audio/voice-mix.mp3" data-start="0" data-duration="35.7"></audio>`, `<audio id="bed" src="audio/music-bed.mp3" data-start="0" data-duration="${DUR}"></audio>`]
  .concat(sfx.map(([n, at, d], i) => `<audio id="s${i}" src="assets/sfx/cl/${n}.mp3" data-start="${at}" data-duration="${d}" data-volume="0.55"></audio>`))
  .concat(scenes.slice(1).map((s, i) => `<audio id="w${i}" src="audio/whoosh.mp3" data-start="${(s[0] - 0.12).toFixed(2)}" data-duration="0.35" data-volume="0.7"></audio>`));

writeFileSync("index.html", `<!doctype html>
<html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=1080, height=1920"><title>CourseLens avatar reel</title>
<style>
@font-face{font-family:Readex;src:url(assets/fonts/readex-pro-arabic-wght-normal.woff2);font-weight:100 900;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
@font-face{font-family:Readex;src:url(assets/fonts/readex-pro-latin-wght-normal.woff2);font-weight:100 900;unicode-range:U+0000-00FF,U+2000-206F}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#f2f3f5}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;font-family:Readex,sans-serif;color:${INK}}
.clip{position:absolute;inset:0;overflow:hidden}.in,.safe{position:absolute;inset:0}.safe{transform-origin:0 0;transform:translate(119px,106px) scale(.78)}
.av,.bot,.paper,.q,.tag,.ai{position:absolute}.av{image-rendering:pixelated;-webkit-mask-image:linear-gradient(#000 86%,transparent 100%);mask-image:linear-gradient(#000 86%,transparent 100%);filter:drop-shadow(6px 0 0 #fff) drop-shadow(-6px 0 0 #fff) drop-shadow(0 -6px 0 #fff)}.av img,.av div{image-rendering:pixelated}
.big{position:absolute;left:40px;width:1000px;text-align:center;font-weight:800;line-height:1.3;direction:rtl}
.bot{width:420px;height:340px;border-radius:70px;background:#2a2a33;border:8px solid ${INK};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px}
.bot b{color:#fff;font-size:60px}
.q{font-size:150px;font-weight:800;color:${RED}}
.paper{width:250px;height:310px;background:#fff;border:7px solid ${INK};border-radius:22px;padding:34px;left:415px;top:760px;opacity:0}
.paper i{display:block;height:16px;border-radius:8px;background:#c9cad0;margin-bottom:24px}
.paper em{font-style:normal;font-weight:800;font-size:54px;color:${RED};display:block;text-align:center}
.card{position:absolute;left:100px;width:880px;top:260px;background:#fff;border:9px solid ${INK};border-radius:50px;padding:50px;text-align:center}
.card b{display:block;margin:0 auto 20px;width:170px;height:170px;border-radius:50%;background:${RED};color:#fff;font-size:120px;line-height:165px}
.card span{display:block;font-size:100px;font-weight:800}.card small{display:block;font-size:60px;font-weight:600;direction:rtl}
#bigeye{position:absolute;left:110px;top:225px}
#btn{position:absolute;left:190px;top:620px;width:700px;height:200px;border-radius:60px;background:${RED};color:#fff;font-size:90px;font-weight:800;display:grid;place-items:center;box-shadow:0 22px 0 #8f0f1f}
.tag{background:#fff;border-radius:40px;padding:14px 40px;font-size:56px;font-weight:700}
${[[60, 260], [700, 230], [380, 220], [50, 480], [760, 470], [390, 380]].map(([x, y], i) => `.t${i}{left:${x}px;top:${y}px}`).join("")}
.ai{top:300px;width:250px;text-align:center;font-size:42px;font-weight:700}
.ai img{width:250px;height:250px;padding:50px;object-fit:contain;background:#fff;border:7px solid ${INK};border-radius:56px;box-shadow:0 20px 0 ${INK};margin-bottom:36px}
#send{position:absolute;left:240px;top:220px;width:600px;height:170px;border-radius:85px;background:${RED};color:#fff;font-size:80px;font-weight:800;display:grid;place-items:center;direction:rtl}
#logo{position:absolute;left:340px;top:420px;width:400px}
.cap{position:absolute;left:60px;width:960px;top:1100px;text-align:center;direction:rtl;opacity:0;z-index:5}
.cap p{display:inline-block;background:${INK};border:6px solid #fff;border-radius:36px;padding:14px 40px;font-size:66px;font-weight:800;line-height:1.45;color:#fff}
#flash{position:absolute;inset:0;background:#fff;opacity:0;z-index:20}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-width="1080" data-height="1920" data-duration="${DUR}">
${scenes.map(([a, b, bg, html], i) => `<section id="sc${i}" class="clip" data-start="${a}" data-duration="${(b - a).toFixed(2)}" data-layout-allow-overflow data-layout-allow-overlap style="z-index:2;background:${bg}"><div class="in"><div class="safe">${html}</div></div></section>`).join("\n")}
<section id="caps" class="clip" data-start="0" data-duration="${DUR}" data-layout-allow-overlap style="z-index:10">
${chunks.map((c, i) => `<div class="cap" id="c${i}"><p>${c.words.map(([w], j) => `<span id="c${i}w${j}">${w}</span>`).join(" ")}</p></div>`).join("\n")}
</section>
<section id="cover" class="clip" data-start="0" data-duration="1" style="z-index:15"><img id="coverimg" src="assets/reel-cover.png" alt="" style="display:block;width:100%;height:100%"></section>
<section id="fx" class="clip" data-start="0" data-duration="${DUR}" style="z-index:30;pointer-events:none"><div id="flash"></div></section>
${audio.join("\n")}
</div>
<script src="assets/gsap.min.js"></script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
const S = ${JSON.stringify(scenes.map((s) => s[0]))}, chunks = ${JSON.stringify(chunks)}, P = ${JSON.stringify({ fps: P.fps, track: P.track, cols: P.cols, rows: ROWS })};

// a different transition into every scene
const moves = [{ scale: 1.04 }, { x: 1080 }, { y: -1920 }, { scale: 0.4, rotation: -12 }, { x: -1080 }, { scale: 2.2 }, { scale: 0.2 }, { y: 1920 }, { x: 1080, rotation: 8 }, { scale: 1.8, rotation: -6 }, { x: -1080 }, { scale: 3 }, { scale: 0.5 }];
S.forEach((at, i) => {
  tl.fromTo("#sc" + i + " .in", { x: 0, y: 0, scale: 1, rotation: 0, ...moves[i] }, { x: 0, y: 0, scale: 1, rotation: 0, duration: i ? 0.28 : 0.45, ease: "power4.out", immediateRender: false }, at);
  if (i) tl.fromTo("#flash", { opacity: 0.85 }, { opacity: 0, duration: 0.18, immediateRender: false }, at);
  const end = S[i + 1] || ${DUR};
  tl.to("#sc" + i, { scale: 1.06, duration: end - at - 0.3, ease: "none" }, at + 0.3);   // slow push in
});

// mouth follows the voice, with a blink every few seconds
const clock = { t: 0 };
const mouths = document.querySelectorAll(".mo"), eyes = document.querySelectorAll(".ey");
const face = () => {
  const i = P.track[Math.min(P.track.length - 1, Math.floor(clock.t * P.fps))] || 0;
  const pos = (100 * (i % P.cols)) / (P.cols - 1) + "% " + (100 * Math.floor(i / P.cols)) / Math.max(1, P.rows - 1) + "%";
  mouths.forEach((el) => (el.style.backgroundPosition = pos));
  const b = (clock.t + 1.3) % 3.4, k = b < 0.08 ? 0 : b < 0.17 ? 1 : b < 0.25 ? 2 : -1;
  eyes.forEach((el) => { el.style.opacity = k < 0 ? 0 : 1; el.style.backgroundPosition = Math.max(0, k) * 50 + "% 0"; });
};
tl.to(clock, { t: ${DUR}, duration: ${DUR}, ease: "none", onUpdate: face }, 0);
face();

// captions: one chunk at a time, the spoken word turns yellow
chunks.forEach((c, i) => {
  const next = chunks[i + 1] ? chunks[i + 1].from : ${DUR};
  tl.set("#c" + i, { opacity: 1 }, c.from);
  tl.fromTo("#c" + i + " p", { scale: 0.7 }, { scale: 1, duration: 0.16, ease: "back.out(2.5)", immediateRender: false }, c.from);
  c.words.forEach(([, at, d], j) => { tl.set("#c" + i + "w" + j, { color: "#ffd60a" }, at); if (j < c.words.length - 1) tl.set("#c" + i + "w" + j, { color: "#fff" }, at + d); });
  tl.set("#c" + i, { opacity: 0 }, Math.min(next - 0.01, c.to + 0.35, c.from >= 33 ? 35.54 : ${DUR}));
});

// opening cover
tl.fromTo("#coverimg", { scale: 1 }, { scale: 1.04, duration: 0.75, ease: "none" }, 0);
tl.to("#coverimg", { scale: 1.5, opacity: 0, duration: 0.25, ease: "power3.in" }, 0.75);

// per-scene action
tl.to("#a1", { scale: 1.12, duration: 0.2, ease: "power3.out" }, 1.05);
tl.fromTo("#sc1 .q", { scale: 0 }, { scale: 1, duration: 0.3, stagger: 0.35, ease: "back.out(3)" }, 2.5);
tl.to("#sc1 .bot", { x: 24, duration: 0.07, repeat: 7, yoyo: true }, 3.9);
const n = { v: 1 };
tl.to(n, { v: 100, duration: 4.2, ease: "power2.in", onUpdate: () => { document.getElementById("count").textContent = Math.round(n.v); } }, 5.4);
for (let i = 0; i < 12; i++) tl.fromTo("#sc2 .p" + i, { x: (i % 2 ? 1 : -1) * 800, y: -500, rotation: i * 40, opacity: 1 }, { x: ((i * 137) % 700) - 350, y: 540 - i * 14, rotation: ((i * 53) % 40) - 20, opacity: 1, duration: 0.35, ease: "power3.out", immediateRender: false }, 5.4 + i * 0.34);
tl.fromTo("#limit", { scale: 0.2 }, { scale: 1, duration: 0.35, ease: "back.out(2.4)" }, 11.0);
tl.fromTo("#limit", { opacity: 0 }, { opacity: 1, duration: 0.1 }, 10.95);
tl.to("#limit", { x: 30, duration: 0.06, repeat: 9, yoyo: true }, 11.4);
for (let i = 0; i < 8; i++) tl.fromTo("#sc4 .p" + i, { x: 0, y: -60, scale: 0.3, opacity: 1 }, { x: Math.cos(i * 0.8) * 620, y: Math.sin(i * 0.8) * 620, rotation: i * 70, scale: 0.8, opacity: 0, duration: 1.2, ease: "power1.out", immediateRender: false }, 13.6 + i * 0.32);
tl.fromTo("#forgot", { opacity: 0, scale: 3 }, { opacity: 1, scale: 1, duration: 0.3, ease: "power4.in" }, 15.6);
tl.fromTo("#blind", { opacity: 0, scale: 4 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power4.in" }, 19.7);
tl.to("#a6", { scale: 1.08, duration: 0.25, ease: "power3.out" }, 18.35);
tl.fromTo("#bigeye", { scaleY: 0.03 }, { scaleY: 1, duration: 0.5, ease: "back.out(2)" }, 21.7);
tl.fromTo("#cl", { opacity: 0, y: 90 }, { opacity: 1, y: 0, duration: 0.3 }, 22.9);
tl.fromTo("#sc7 .tag", { scale: 0 }, { scale: 1, duration: 0.25, stagger: 0.08, ease: "back.out(2)" }, 24.3);
tl.to("#btn", { y: 26, duration: 0.09, repeat: 1, yoyo: true }, 24.5);
document.querySelectorAll("#sc7 .tag").forEach((el, i) => tl.to(el, { x: 540 - el.offsetLeft - el.offsetWidth / 2, y: 720 - el.offsetTop, scale: 0, duration: 0.45, ease: "power3.in" }, 25.3 + i * 0.2));
tl.fromTo("#sc8 .ai", { y: -600 }, { y: 0, duration: 0.4, stagger: 0.18, ease: "bounce.out" }, 27.45);
tl.fromTo("#specs", { y: -400 }, { y: 0, duration: 0.5, ease: "bounce.out" }, 29.5);
tl.fromTo("#send", { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, 31.4);
tl.to("#send", { scale: 1.1, duration: 0.3, repeat: 5, yoyo: true }, 31.8);
tl.fromTo("#bone", { rotation: 14, transformOrigin: "0% 100%" }, { rotation: -22, duration: 0.3, repeat: 5, yoyo: true, ease: "power2.in" }, 33.7);
tl.to("#laptop", { x: 16, duration: 0.05, repeat: 30, yoyo: true }, 33.9);
tl.fromTo("#logo", { scale: 0.3, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.45, ease: "back.out(2)" }, 35.6);
window.__timelines["main"] = tl;
</script></body></html>
`);
console.log("index.html:", scenes.length, "scenes,", chunks.length, "captions");
