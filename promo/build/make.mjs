// Generates promo/en and promo/ar (one project each) from a single shared timeline.
// Run from promo/: node build/make.mjs, then node build/render.mjs en|ar
//
// The film is told by one eye, "your AI": it shuts because it cannot see the course,
// opens when the button is pressed, and shuts by itself in front of the password.
import { writeFileSync, mkdirSync, cpSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const END = 30;

const L = {
  en: {
    dir: "ltr", font: "Archivo",
    h1: "My AI can explain anything.",
    chips: ["Black holes", "Calculus", "World War II"],
    except: "Except my course.", cant: "It can't see it.",
    weeks: "weeks", vids: "videos a week", videos: "videos", copied: "copied by hand",
    exam1: "Exam:", exam2: "tomorrow.",
    built1: "So I built", built2: "one button.",
    whole: "The whole course.", prompt: "One clean prompt.",
    knows: "Now it knows my course.", ask: "Explain week 7 before my exam.",
    ans: "Week 7 is subnetting, and your P2 asks for it. Let's start from your own lecture.",
    pw1: "It never sees", pw2: "your password.",
    slogan: "Your AI can now see your e-learning material.",
    foot: "Free for Chrome & Firefox", foot2: "A student project, not affiliated with HTU or Pearson",
  },
  ar: {
    dir: "rtl", font: "Readex Pro",
    h1: "الذكاء الاصطناعي بيشرحلي أي إشي.",
    chips: ["الثقوب السوداء", "التفاضل والتكامل", "الحرب العالمية"],
    except: "إلا مادتي.", cant: "مش شايفها.",
    weeks: "أسبوع", vids: "فيديو بالأسبوع", videos: "فيديو", copied: "نسخ ولصق بإيدي",
    exam1: "الامتحان", exam2: "بكرا.",
    built1: "فعملت", built2: "كبسة وحدة.",
    whole: "المادة كلها.", prompt: "برومبت واحد جاهز.",
    knows: "صار فاهم مادتي.", ask: "اشرحلي أسبوع 7 قبل الامتحان.",
    ans: "أسبوع 7 عن الـ subnetting، وهو المطلوب بـ P2. خلينا نبدأ من محاضرتك.",
    pw1: "كلمة السر؟", pw2: "ما بيشوفها.",
    slogan: "الذكاء الاصطناعي تبعك صار شايف مادتك.",
    foot: "مجاني على Chrome و Firefox", foot2: "مشروع طلابي، غير تابع لـ HTU أو Pearson",
  },
};

// Narration start times; lengths are read from the files. Missing files are skipped.
const VOICE_AT = [0.1, 4.75, 10.3, 12.45, 14.4, 18.75, 23.1, 26.1];
// [file, start, volume]
const SFX = [
  ["pop", 0.45, 0.4], ["pop", 0.85, 0.4], ["pop", 1.25, 0.4], ["whoosh", 2.2, 0.35],
  ["impact-bass-1", 2.35, 0.5], ["shut", 3.4, 0.7], ["whoosh-short", 4.65, 0.4],
  ["tiles", 5.0, 0.4], ["impact-bass-2", 6.9, 0.45],
  ["key-press", 8.0, 0.5], ["key-press", 8.4, 0.5], ["key-press", 8.8, 0.5], ["key-press", 9.2, 0.5],
  ["key-press", 9.5, 0.5], ["key-press", 9.75, 0.5], ["alarm", 10.25, 0.7],
  ["riser", 3.85, 0.16], ["click", 13.82, 0.9], ["launch", 13.85, 0.4],
  ["vortex", 14.2, 0.45], ["sparkle", 14.5, 0.3], ["ping", 16.75, 0.3],
  ["whoosh-short", 18.7, 0.4], ["pop", 19.7, 0.4], ["notification", 20.9, 0.22],
  ["whoosh", 23.0, 0.4], ["shut", 24.0, 0.45], ["whoosh-short", 25.5, 0.4],
  ["impact-bass-1", 26.35, 0.5], ["sparkle", 27.6, 0.25],
];

const len = (f) => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const words = (s) => s.split(" ").map((w) => `<span class="w">${esc(w)}</span>`).join(" ");

function audio(lang) {
  const out = [];
  const add = (src, at, vol, track) => {
    const file = join(root, src);
    if (!existsSync(file)) return;
    const dur = Math.min(len(file), END - at).toFixed(2);
    out.push(`<audio id="a${out.length}" src="${src}" data-start="${at}" data-duration="${dur}" data-track-index="${track}" data-volume="${vol}"></audio>`);
  };
  VOICE_AT.forEach((at, i) => add(`assets/voice/${lang}-line${i + 1}.mp3`, at, 1, 2));
  SFX.forEach(([n, at, vol], i) => add(`assets/sfx/${n}.mp3`, at, vol, 3 + (i % 4)));
  add("assets/music/tension.mp3", 0, 0.3, 1);
  add("assets/music/lift.mp3", 13.9, 0.26, 1);
  return out.join("\n  ");
}

function build(lang) {
  const t = L[lang];
  const T = (id, cls, text, style = "") => `<div id="${id}" class="t ${cls}" dir="${t.dir}" style="${style}">${words(text)}</div>`;
  const R = (id, a, b, html) => `<section id="${id}" class="clip" data-start="${a}" data-duration="${(b - a).toFixed(2)}" data-track-index="0">${html}</section>`;

  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=1080, height=1920">
<title>HTU Bridge promo (${lang})</title>
<style>
@font-face{font-family:Archivo;src:url(assets/fonts/archivo-latin-wght-normal.woff2);font-weight:100 900}
@font-face{font-family:"Readex Pro";src:url(assets/fonts/readex-pro-arabic-wght-normal.woff2);font-weight:160 700;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
@font-face{font-family:"Readex Pro";src:url(assets/fonts/readex-pro-latin-wght-normal.woff2);font-weight:160 700;unicode-range:U+0000-00FF,U+2000-206F,U+2200-22FF}
@font-face{font-family:"JetBrains Mono";src:url(assets/fonts/jetbrains-mono-latin-wght-normal.woff2);font-weight:100 800}
*{box-sizing:border-box;margin:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:#0b0b0f}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;font-family:"${t.font}",sans-serif;color:#fff;background:#0b0b0f}
.clip,.full{position:absolute;inset:0}
#glow{background:radial-gradient(760px 760px at 50% 27%,rgba(210,35,52,.34),transparent 70%)}
#alarm{background:radial-gradient(1100px 1300px at 50% 50%,transparent 35%,rgba(210,35,52,.75));opacity:0}
#paper{background:radial-gradient(1000px 1100px at 50% 35%,#fff,#e9ebef);clip-path:circle(0px at 540px 1130px)}
#red{background:linear-gradient(160deg,#e5323f,#8f0f25);clip-path:inset(100% 0 0 0)}
#paper2{background:radial-gradient(1000px 1000px at 50% 35%,#fff,#e9ebef);clip-path:circle(0px at 540px 520px)}
#ring{position:absolute;left:540px;top:1130px;width:200px;height:200px;margin:-100px;border-radius:50%;border:14px solid #d22334;opacity:0}
.t{position:absolute;left:60px;width:960px;text-align:center;font-weight:800;line-height:${lang === "ar" ? 1.32 : 1.06};letter-spacing:${lang === "ar" ? 0 : "-.035em"};text-wrap:balance}
.w{display:inline-block;will-change:transform}
.xl{font-size:${lang === "ar" ? 144 : 158}px}.l{font-size:${lang === "ar" ? 98 : 108}px}.m{font-size:64px;font-weight:650}
.ink{color:#121216}.rd{color:#d22334}.hot{color:#ff4656}
#eye{position:absolute;left:240px;top:360px;width:600px;height:380px;overflow:visible}
.pill{position:absolute;left:190px;width:700px;height:124px;border-radius:34px;background:#1a1a21;border:2px solid #2c2c36;display:flex;align-items:center;justify-content:space-between;padding:0 44px;font-size:52px;font-weight:600}
.pill i{font-style:normal;width:64px;height:64px;border-radius:50%;background:#2fbf71;color:#08140d;display:grid;place-items:center;font-size:40px;font-weight:800}
#wall{position:absolute;left:0;top:0}
#wallBox{perspective:1500px}
.num{font-size:330px;font-weight:850;line-height:1;letter-spacing:-.05em;font-family:Archivo}
.keys{position:absolute;top:1440px;left:0;width:1080px;display:flex;justify-content:center;gap:26px;font-family:"JetBrains Mono"}
.key{height:120px;min-width:132px;padding:0 32px;border-radius:24px;background:#f2f3f5;color:#121216;font-size:48px;font-weight:700;display:grid;place-items:center;box-shadow:0 12px 0 #9a9ca5}
#btn{position:absolute;left:110px;top:1030px;width:860px;height:200px;border-radius:52px;background:linear-gradient(180deg,#f0505c,#c21a2c);display:grid;place-items:center;font:750 76px Archivo;letter-spacing:-.02em;box-shadow:0 0 140px rgba(229,50,63,.65),inset 0 3px 0 rgba(255,255,255,.35),0 20px 0 #7d0d20}
#cursor{opacity:0;position:absolute;left:560px;top:1130px;width:130px;height:130px;filter:drop-shadow(0 10px 18px rgba(0,0,0,.5))}
#file{position:absolute;left:270px;top:850px;width:540px;height:600px;border-radius:40px;background:#121216;box-shadow:0 50px 120px rgba(163,19,42,.35);padding:48px;font-family:"JetBrains Mono";color:#fff;overflow:hidden}
#file b{font-size:50px;color:#ff5a68}
.ln{position:relative;height:26px;border-radius:13px;background:#3a3a45;margin-top:34px;transform-origin:0 50%}.ln.h{background:#d22334}
#chat{position:absolute;left:60px;top:770px;width:960px;height:800px;border-radius:56px;background:#fff;box-shadow:0 50px 130px rgba(18,18,22,.2)}
#att{position:absolute;right:48px;top:48px;height:92px;padding:0 34px;border-radius:26px;background:#121216;color:#fff;font:600 38px "JetBrains Mono";display:flex;align-items:center;gap:18px}
#att s{width:18px;height:18px;border-radius:50%;background:#d22334}
.bub{position:absolute;border-radius:44px;padding:34px 44px;font-size:52px;font-weight:550;line-height:1.3;color:#121216}
#q{right:48px;top:166px;max-width:760px;background:linear-gradient(160deg,#e5323f,#b51a30);color:#fff;border-bottom-right-radius:10px}
#ans{left:48px;top:424px;width:800px;background:#eceef2;border-bottom-left-radius:10px}
#pw{position:absolute;left:140px;top:1180px;width:800px;height:170px;border-radius:48px;background:rgba(255,255,255,.14);border:4px solid rgba(255,255,255,.7);display:flex;align-items:center;justify-content:center;gap:30px}
#pw i{width:38px;height:38px;border-radius:50%;background:#fff}
#logoW{position:absolute;left:350px;top:330px;width:380px;height:380px;border-radius:90px;overflow:hidden;box-shadow:0 50px 110px rgba(163,19,42,.4)}
#logoW img{width:100%;height:100%;display:block}
#sheen{position:absolute;top:-100px;left:-260px;width:120px;height:620px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.75),transparent);transform:rotate(22deg)}
#brand{position:absolute;left:0;width:1080px;top:750px;text-align:center;font:850 136px Archivo;letter-spacing:-.045em;color:#121216}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-width="1080" data-height="1920" data-duration="${END}">
  <div id="glow" class="full"></div>

  ${R("s1", 0, 4.8, `
    ${T("h1", "l", t.h1, `top:${lang === "ar" ? 150 : 190}px`)}
    ${t.chips.map((c, i) => `<div class="pill" id="p${i}" dir="${t.dir}" style="top:${960 + i * 152}px"><span>${c}</span><i>✓</i></div>`).join("")}
    ${T("except", "xl", t.except, "top:920px")}
    ${T("cant", "l hot", t.cant, `top:${lang === "ar" ? 1150 : 1300}px`)}`)}

  <div id="wallBox" class="full"><canvas id="wall" width="1080" height="1920"></canvas></div>

  ${R("s2", 4.8, 12.3, `
    <div id="n1" class="t" style="top:220px"><div class="num"><span id="c11">11</span></div><div class="m" dir="${t.dir}">${t.weeks}</div></div>
    <div id="n2" class="t" style="top:220px"><div class="num">× 15</div><div class="m" dir="${t.dir}">${t.vids}</div></div>
    <div id="n3" class="t" style="top:190px"><div class="num hot" style="font-size:420px">165</div><div class="m" dir="${t.dir}">${t.videos}</div></div>
    <div id="cp" class="t m" style="top:1330px" dir="${t.dir}"><span dir="ltr" style="display:inline-block"><span id="cnt" class="hot">0</span> / 165</span> ${t.copied}</div>
    <div class="keys" id="keys"><div class="key">Ctrl</div><div class="key" id="kC">C</div><div class="key" id="kV">V</div></div>
    <div id="dim" class="full" style="background:#0b0b0f;opacity:0"></div><div id="alarm" class="full"></div>
    ${T("ex1", "xl", t.exam1, "top:690px")}${T("ex2", "xl hot", t.exam2, `top:${lang === "ar" ? 890 : 870}px;font-size:200px`)}`)}

  ${R("s3", 12.3, 14.6, `
    ${T("b1", "l", t.built1, "top:560px")}${T("b2", "xl", t.built2, "top:700px")}
    <div id="btn">Copy course for AI</div>`)}

  <div id="paper" class="full"></div><div id="ring"></div>

  ${R("s4", 13.9, 18.9, `
    <div id="file"><b>course.md</b><div class="ln h" style="width:52%"></div><div class="ln" style="width:94%"></div><div class="ln" style="width:76%"></div><div class="ln h" style="width:44%"></div><div class="ln" style="width:88%"></div><div class="ln" style="width:97%"></div><div class="ln" style="width:60%"></div></div>
    <canvas id="swirl" class="full" width="1080" height="1920"></canvas>
    ${T("w1", "l ink", t.whole, "top:200px")}${T("w2", "l rd", t.prompt, "top:200px")}`)}

  ${R("s5", 18.7, 23.2, `
    ${T("k1", "l ink", t.knows, "top:500px;font-size:92px")}
    <div id="chat"><div id="att"><s></s>course.md</div>
      <div class="bub" id="q" dir="${t.dir}">${esc(t.ask)}</div><div class="bub" id="ans" dir="${t.dir}">${words(t.ans)}</div></div>`)}

  <div id="red" class="full"></div>
  ${R("s6", 23, 25.9, `
    ${T("pw1", "xl", t.pw1, "top:800px;font-size:132px")}${T("pw2", "xl", t.pw2, "top:965px;font-size:132px")}
    <div id="pw">${"<i></i>".repeat(8)}</div>`)}
  <div id="paper2" class="full"></div>

  <svg id="eye" viewBox="-300 -190 600 380"><defs><clipPath id="lid"><path d="M-280 0Q0-290 280 0Q0 290-280 0Z"/></clipPath></defs>
    <g id="lidG"><g clip-path="url(#lid)"><g id="pupil"><circle r="92" fill="#d22334"/><circle id="glint" cx="30" cy="-32" r="20" fill="#fff"/></g></g>
    <path id="rim" d="M-280 0Q0-290 280 0Q0 290-280 0Z" fill="none" stroke="#fff" stroke-width="30" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></g></svg>

  <svg id="cursor" viewBox="0 0 24 24"><path d="M4 2l15 12.5-7 .6 4 7.6-3 1.4-3.8-7.8L4 21z" fill="#fff" stroke="#121216" stroke-width="1.3"/></svg>

  ${R("s7", 25.5, END, `
    <div id="logoW"><img src="assets/logo.svg" alt=""><div id="sheen"></div></div>
    <div id="brand">HTU Bridge</div>
    ${T("slog", "ink", t.slogan, `top:960px;font-size:${lang === "ar" ? 88 : 94}px`)}
    <div id="ft" class="t rd" dir="${t.dir}" style="top:1340px;font-size:50px;letter-spacing:0">${esc(t.foot)}</div>
    <div id="ft2" class="t" dir="${t.dir}" style="top:1420px;font-size:32px;letter-spacing:0;font-weight:500;color:#6b6b75">${esc(t.foot2)}<br><span dir="ltr">Voice &amp; sound: elevenlabs.io</span></div>`)}

  ${audio(lang)}
</div>
<script src="assets/gsap.min.js"></script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
const rise = (sel, at, o = {}) => tl.fromTo(sel + " .w", { y: 90, opacity: 0, filter: "blur(14px)" },
  { y: 0, opacity: 1, filter: "blur(0px)", duration: .5, ease: "power4.out", stagger: .09, ...o }, at);
const slam = (sel, at) => tl.fromTo(sel, { scale: 2.6, opacity: 0, filter: "blur(22px)" },
  { scale: 1, opacity: 1, filter: "blur(0px)", duration: .34, ease: "power4.in" }, at - .28);
const out = (sel, at, o = {}) => tl.to(sel, { opacity: 0, y: -80, duration: .25, ease: "power2.in", ...o }, at);
const shake = (sel, at, a = 14) => [1, -.8, .55, -.35, .2, 0].forEach((k, i) =>
  tl.to(sel, { x: a * k, y: -a * k * .6, duration: .045 }, at + i * .045));
const shut = (at) => tl.to("#lidG", { scaleY: .035, duration: .16, ease: "power3.in", svgOrigin: "0 0" }, at);
const open = (at, d = .5) => tl.to("#lidG", { scaleY: 1, duration: d, ease: "back.out(1.9)", svgOrigin: "0 0" }, at);
const look = (x, y, at, d = .22) => tl.to("#pupil", { x, y, duration: d, ease: "power3.out" }, at);
tl.set("#lidG", { scaleY: 1, svgOrigin: "0 0" }, 0);

// 1. Hook. Frame 0 already carries the headline and a wide-open eye.
tl.fromTo("#h1", { scale: 1.12 }, { scale: 1, duration: 2.2, ease: "power2.out" }, 0);
tl.fromTo("#eye", { scale: 1.1, y: 110 }, { scale: 1, y: 110, duration: 2.2, ease: "power2.out" }, 0);
tl.fromTo("#glow", { opacity: 1 }, { opacity: .65, duration: .8, yoyo: true, repeat: 5, ease: "sine.inOut" }, 0);
[0, 1, 2].forEach((i) => {
  const at = .4 + i * .4;
  tl.fromTo("#p" + i, { x: i % 2 ? 900 : -900, rotation: i % 2 ? 8 : -8 }, { x: 0, rotation: 0, duration: .42, ease: "back.out(1.5)" }, at);
  tl.fromTo("#p" + i + " i", { scale: 0 }, { scale: 1, duration: .3, ease: "back.out(3)" }, at + .25);
  look(i % 2 ? 60 : -60, 40 + i * 14, at);
  tl.to("#p" + i, { y: 1300, rotation: i % 2 ? 24 : -24, duration: .4, ease: "power2.in" }, 2.05 + i * .04);
});
out("#h1", 2.05); look(0, 62, 2.2);
slam("#except", 2.45); shake("#eye", 2.45, 20);
tl.to("#except", { scale: 1.06, duration: 2, ease: "none" }, 2.5);
look(-110, 60, 2.75, .18); look(110, 60, 3.0, .18); look(0, 70, 3.25, .15);
shut(3.4); tl.to("#rim", { stroke: "#ff4656", duration: .1 }, 3.45);
rise("#cant", 3.45, { stagger: .06 }); shake("#s1", 3.5, 10);

// 2. The pain: a literal 11 x 15 wall of videos, copied by hand.
tl.to("#eye", { scale: .3, y: -330, opacity: 0, duration: .35, ease: "power3.in" }, 4.5);
slam("#n1", 5.05); out("#n1", 5.85); slam("#n2", 6.2); out("#n2", 6.7); slam("#n3", 7.0); shake("#wallBox", 7.0, 18); shake("#n3", 7.02, 18);
tl.fromTo("#cp", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .3 }, 7.7);
tl.fromTo("#keys", { opacity: 0, y: 120 }, { opacity: 1, y: 0, duration: .4, ease: "back.out(1.6)" }, 7.6);
[8, 8.8, 9.5].forEach((at, i) => { [["#kC", at], ["#kV", at + (i == 2 ? .25 : .4)]].forEach(([k, a]) => {
  tl.to(k, { y: 12, boxShadow: "0 0px 0 #9a9ca5", duration: .06 }, a - .06); tl.to(k, { y: 0, boxShadow: "0 12px 0 #9a9ca5", duration: .12 }, a + .02); });
  tl.set("#cnt", { textContent: i + 1 }, at + .42); });
tl.to("#dim", { opacity: .86, duration: .2 }, 10.05);
slam("#ex1", 10.3); slam("#ex2", 10.75); shake("#s2", 10.78, 22);
tl.fromTo("#alarm", { opacity: 0 }, { opacity: 1, duration: .26, yoyo: true, repeat: 5, ease: "sine.inOut" }, 10.3);
tl.to(["#ex1", "#ex2"], { scale: 1.07, duration: 1.2, ease: "none" }, 10.85);
tl.to("#s2", { opacity: 0, scale: .8, duration: .3, ease: "power3.in" }, 12.0);
tl.to("#wallBox", { opacity: 0, duration: .2 }, 11.9);

// 3. The turn: silence, one button, one click.
rise("#b1", 12.4); slam("#b2", 12.95);
tl.fromTo("#btn", { scale: .5, opacity: 0, y: 120 }, { scale: 1, opacity: 1, y: 0, duration: .55, ease: "back.out(1.7)" }, 12.75);
tl.set("#cursor", { x: 560, y: 900, opacity: 0 }, 0);
tl.to("#cursor", { x: 60, y: 10, opacity: 1, duration: .75, ease: "power3.inOut" }, 13.05);
tl.to("#cursor", { scale: .8, duration: .08 }, 13.82); tl.to("#btn", { y: 18, scale: .97, duration: .08 }, 13.82);
tl.to("#cursor", { opacity: 0, scale: 1.2, duration: .25 }, 13.98);
tl.fromTo("#paper", { clipPath: "circle(0px at 540px 1130px)" }, { clipPath: "circle(1500px at 540px 1130px)", duration: .6, ease: "power2.inOut" }, 13.9);
tl.fromTo("#ring", { scale: .4, opacity: 1 }, { scale: 14, opacity: 0, duration: .8, ease: "power2.out", immediateRender: false }, 13.9);

// 4. The eye opens and the wall of videos pours into one file.
tl.set("#eye", { scale: 1.12, y: 20, opacity: 0 }, 13.6); tl.set("#rim", { stroke: "#121216" }, 13.6);
tl.to("#eye", { opacity: 1, duration: .15 }, 14.25); open(14.4, .6);
look(-100, 10, 14.95); look(100, 10, 15.35); look(0, 78, 15.75);
rise("#w1", 14.5); out("#w1", 16.35); rise("#w2", 16.6);
tl.fromTo("#file", { scale: .3, opacity: 0, rotation: -14 }, { scale: 1, opacity: 1, rotation: 0, duration: .6, ease: "back.out(1.5)" }, 14.5);
tl.fromTo("#file .ln", { scaleX: 0 }, { scaleX: 1, duration: .5, stagger: .2, ease: "power2.out" }, 15.1);
tl.to("#file", { scale: 1.1, duration: .16, yoyo: true, repeat: 1 }, 16.75);
tl.to("#file", { rotation: 2.5, y: -22, duration: 1.2, ease: "sine.inOut" }, 17.1);
tl.to("#lidG", { scaleY: .035, duration: .1, yoyo: true, repeat: 1 }, 17.4);

// 5. The file drops into the chat; the same AI can now answer.
tl.to("#file", { x: 250, y: -80, scale: .12, opacity: 0, rotation: 0, duration: .5, ease: "power3.in" }, 18.35);
out("#w2", 18.4); tl.to("#eye", { scale: .5, y: -150, duration: .6, ease: "power3.inOut" }, 18.4);
tl.fromTo("#chat", { y: 1200, rotationX: 24, transformPerspective: 1600 }, { y: 0, rotationX: 0, duration: .7, ease: "power4.out" }, 18.65);
tl.fromTo("#att", { scale: 0 }, { scale: 1, duration: .4, ease: "back.out(2.2)" }, 19.0);
rise("#k1", 19.2);
tl.fromTo("#q", { scale: 0, transformOrigin: "100% 100%" }, { scale: 1, duration: .4, ease: "back.out(1.6)" }, 19.7);
tl.fromTo("#ans", { scale: 0, transformOrigin: "0% 0%" }, { scale: 1, duration: .35, ease: "back.out(1.4)" }, 20.75);
tl.fromTo("#ans .w", { opacity: 0 }, { opacity: 1, duration: .12, stagger: .085 }, 20.9);
look(40, 70, 19.7); look(-50, 75, 20.8); look(0, 75, 21.8, .6);
tl.to("#chat", { scale: 1.035, duration: 2.3, ease: "none" }, 20.8);

// 6. The eye shuts itself in front of the password.
tl.fromTo("#red", { clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0% 0 0 0)", duration: .4, ease: "power4.inOut", overwrite: true }, 22.85);
tl.to("#eye", { scale: 1.05, y: -10, duration: .45, ease: "power3.inOut" }, 22.9);
tl.to("#rim", { stroke: "#fff", duration: .2 }, 23); tl.to("#pupil circle:first-child", { fill: "#fff", duration: .2 }, 23); tl.to("#glint", { fill: "#d22334", duration: .2 }, 23);
tl.fromTo("#pw", { scale: .7, opacity: 0 }, { scale: 1, opacity: 1, duration: .4, ease: "back.out(1.8)" }, 23.2);
tl.fromTo("#pw i", { scale: 0 }, { scale: 1, duration: .2, stagger: .06, ease: "back.out(3)" }, 23.3);
rise("#pw1", 23.2); look(0, 80, 23.4); shut(24); rise("#pw2", 23.85);
tl.to("#pw", { scale: 1.05, duration: 1.4, ease: "none" }, 24.2);

// 7. Lockup: the eye opens one last time and becomes the bridge.
tl.to("#paper2", { clipPath: "circle(1800px at 540px 520px)", duration: .55, ease: "power2.inOut" }, 25.4);
tl.set("#rim", { stroke: "#121216" }, 25.62); tl.set("#pupil circle:first-child", { fill: "#d22334" }, 25.62); tl.set("#glint", { fill: "#fff" }, 25.62);
look(0, 0, 25.5, .1); tl.set("#eye", { scale: 1, y: -30 }, 25.5); open(25.65, .4);
tl.to("#eye", { scale: .2, opacity: 0, duration: .22, ease: "power3.in" }, 26.2);
tl.fromTo("#logoW", { scale: .1, rotation: -20, opacity: 0 }, { scale: 1, rotation: 0, opacity: 1, duration: .6, ease: "back.out(1.9)" }, 26.35);
tl.fromTo("#brand", { opacity: 0, y: 60, filter: "blur(12px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: .5, ease: "power4.out" }, 26.55);
rise("#slog", 26.75, { stagger: .12 });
tl.fromTo("#sheen", { left: -260 }, { left: 560, duration: .9, ease: "power2.inOut" }, 27.6);
tl.fromTo(["#ft", "#ft2"], { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .5, stagger: .15 }, 28);
tl.to("#logoW", { y: -14, duration: 1.6, ease: "sine.inOut" }, 28.2);

// Canvas: 165 tiles, drawn as a pure function of time so every seek is identical.
const wall = document.getElementById("wall").getContext("2d"), sw = document.getElementById("swirl").getContext("2d");
const clamp = (v) => Math.max(0, Math.min(1, v)), ease3 = (v) => 1 - (1 - v) ** 3;
const rnd = (n) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };
function tile(c, x, y, w, h, a, fill, tri) {
  c.globalAlpha = a; c.fillStyle = fill; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, 9); c.fill();
  c.fillStyle = tri; c.beginPath(); c.moveTo(x - w * .13, y - h * .22); c.lineTo(x + w * .19, y); c.lineTo(x - w * .13, y + h * .22); c.fill();
}
function draw(t) {
  wall.clearRect(0, 0, 1080, 1920); sw.clearRect(0, 0, 1080, 1920);
  if (t > 4.8 && t < 12.3) for (let i = 0; i < 165; i++) {
    const r = Math.floor(i / 15), col = i % 15;
    const p = ease3(clamp((t - 5 - r * .12 - col * .016) / .35)); if (p <= 0) continue;
    const done = i < (t > 9.92 ? 3 : t > 9.22 ? 2 : t > 8.42 ? 1 : 0);
    const wave = .5 + .5 * Math.sin(t * 5 - (r + col) * .5);
    tile(wall, 78 + col * 66, 760 + r * 50 + (1 - p) * 500, 58, 42, p * (done ? 1 : .75 + .25 * wave), done ? "#2fbf71" : "#3d3d4b", done ? "#08140d" : "#ff4656");
  }
  if (t > 13.9 && t < 17.2) for (let i = 0; i < 165; i++) {
    const at = 14.05 + rnd(i) * 1.75, p = clamp((t - at) / .95); if (p <= 0 || p >= 1) continue;
    const e = p * p * (3 - 2 * p), ang = rnd(i + 500) * 6.283 + e * 3.4, rad = (1 - e) * (850 + rnd(i + 900) * 350), s = 1.7 - e * 1.3;
    tile(sw, 540 + Math.cos(ang) * rad, 1150 + Math.sin(ang) * rad * 1.2, 92 * s, 66 * s, Math.min(1, p * 5) * clamp((1150 + Math.sin(ang) * rad * 1.2 - 330) / 160), "#121216", "#ff4656");
  }
}
const clock = { t: 0 };
tl.to(clock, { t: ${END}, duration: ${END}, ease: "none", onUpdate: () => draw(clock.t) }, 0);
tl.fromTo("#wall", { rotationX: 0, scale: 1 }, { rotationX: 16, scale: 1.04, duration: 5, ease: "sine.inOut" }, 5);
draw(0);
window.__timelines.main = tl;
</script></body></html>
`;
}

for (const lang of ["en", "ar"]) {
  const dir = join(root, lang);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), build(lang));
  cpSync(join(root, "assets"), join(dir, "assets"), { recursive: true });
}
console.log("wrote promo/en/index.html and promo/ar/index.html");
