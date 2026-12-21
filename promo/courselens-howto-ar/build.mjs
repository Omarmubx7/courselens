// Generates index.html. Same design system as promo/avatar: talking pixel avatar in every scene.
// Caption and scene timing follow audio/voice.mp3.
// Every action is declared once with its sound, so nothing moves silently.
import { writeFileSync, readFileSync } from "node:fs";

const INK = "#17141a", RED = "#e0262f", LIGHT = "#f2f3f5", GREEN = "#157f43";

const P = JSON.parse(readFileSync("assets/px-track.json", "utf8")), M = P.mouth, E = P.eyes, ROWS = Math.ceil(P.count / P.cols);
const pc = (v) => ((v / P.size) * 100).toFixed(3) + "%";
const piece = (cls, r, file, cols, rows, extra = "") => `<div class="${cls}" style="position:absolute;left:${pc(r.x)};top:${pc(r.y)};width:${pc(r.w)};height:${pc(r.h)};background:url(assets/${file}) 0 0/${cols * 100}% ${rows * 100}%;${extra}"></div>`;
const av = (i, x, y, w) => { const nw = Math.round(w * 1.08);
  return `<div id="a${i}" class="av" style="left:${Math.round(x + w / 2 - nw / 2)}px;top:${Math.round(y + 0.06 * w)}px;width:${nw}px;height:${nw}px"><img src="assets/px-base.png" alt="" style="width:100%;display:block">${piece("mo", M, "px-mouths.png", P.cols, ROWS)}${piece("ey", E, "px-eyes.png", 3, 1, "opacity:0")}</div>`; };

const eye = (w) => `<svg viewBox="0 0 400 220" width="${w}" style="display:block;overflow:visible"><path d="M10 110Q200 -70 390 110Q200 290 10 110Z" fill="#fff" stroke="${INK}" stroke-width="12"/><circle cx="200" cy="110" r="64" fill="${RED}"/><circle cx="200" cy="110" r="28" fill="${INK}"/><circle cx="222" cy="88" r="11" fill="#fff"/></svg>`;
const big = (txt, top, size, color = INK, id = "") => `<div ${id ? `id="${id}"` : ""} class="big" style="top:${top}px;font-size:${size}px;color:${color}">${txt}</div>`;
const win = (top, h, bar, body) => `<div class="win" style="top:${top}px;height:${h}px"><div class="bar"><i></i><i></i><i></i><span>${bar}</span></div>${body}</div>`;
const cursor = (id, x, y) => `<svg id="${id}" class="cur" style="left:${x}px;top:${y}px" viewBox="0 0 60 80" width="110"><path d="M4 4v60l16-14l10 24l13-6l-10-23h22z" fill="#fff" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/></svg>`;
const tiles = (top) => [["ChatGPT-Logo", "ChatGPT"], ["claude", "Claude"], ["Google_Gemini_icon_2025", "Gemini"]].map(([f, n], i) => `<div class="ai" style="left:${40 + i * 263}px;top:${top}px"><img src="assets/logo/${f}.svg" alt=""><span>${n}</span></div>`).join("") + `<div class="ai" style="left:829px;top:${top}px"><div class="plus">+</div><span>Other</span></div>`;
const paper = (i, label) => `<div class="paper p${i}" data-layout-allow-safe-zone data-layout-allow-occlusion><i></i><i></i><i></i><em data-layout-allow-safe-zone data-layout-allow-occlusion>${label}</em></div>`;

const caveman = `<svg id="cave" viewBox="0 0 900 900" width="560" style="position:absolute;left:0;top:190px;overflow:visible" stroke="${INK}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round">
<path d="M180 900Q190 600 330 560L450 640L560 545Q700 600 720 900Z" fill="#e3a23c"/>
<g fill="#6a3f17" stroke="none"><circle cx="300" cy="720" r="30"/><circle cx="460" cy="790" r="38"/><circle cx="610" cy="690" r="26"/><circle cx="360" cy="850" r="22"/></g>
<path d="M230 360Q150 130 330 140Q380 40 480 120Q610 60 640 190Q740 230 660 370L690 520L600 470Q560 610 450 610Q330 610 290 470L200 520Z" fill="#3a2417"/>
<path d="M310 260Q450 190 590 260L580 440Q540 540 450 540Q360 540 320 440Z" fill="#d9a074"/>
<path d="M330 300Q390 265 450 300Q510 265 570 300" fill="none" stroke-width="30"/>
<circle cx="392" cy="350" r="15" fill="${INK}"/><circle cx="508" cy="350" r="15" fill="${INK}"/><path d="M450 355Q415 420 470 420" fill="none"/>
<path d="M370 465Q450 440 530 465Q500 520 450 520Q400 520 370 465Z" fill="#6b1d26"/><path d="M400 462l15 22l18-24M470 460l15 24l15-20" fill="#fff"/>
<g id="bone"><path d="M640 640L800 360" fill="none" stroke="${INK}" stroke-width="72"/><path d="M640 640L800 360" fill="none" stroke="#f4ead2" stroke-width="52"/><g fill="#f4ead2"><circle cx="785" cy="335" r="42"/><circle cx="838" cy="372" r="42"/></g><circle cx="645" cy="640" r="55" fill="#d9a074"/></g></svg>`;

// d: seconds, bg, cap (| splits chunks), av: [x, y, w], html
const S = [
  { d: 4.2, bg: LIGHT, cap: "شفت الرابط|اللي بالبايو؟|أيوا هاد!", av: [40, 470, 1000],
    html: `<div id="bio">${eye(120)}<div><b>CourseLens</b><u>courselens.mubx.dev</u></div></div>${cursor("cur0", 800, 370)}` },
  { d: 4.0, bg: INK, cap: "هاد CourseLens|بيخلي الإي آي|يشوف مادتك", av: [280, 790, 520],
    html: `<div id="bigeye">${eye(820)}</div>${big("CourseLens", 615, 130, "#fff", "name")}` },
  { d: 4.2, bg: "#f6dfae", cap: "بدل ما تنسخ|صفحة صفحة|زي رجل الكهف!", av: [510, 700, 560],
    html: `${caveman}${Array.from({ length: 6 }, (_, i) => paper(i, "صفحة")).join("")}${big('<span dir="rtl">مية صفحة؟!</span>', 250, 96, RED, "shock").replace('class="big" style="', 'class="big" style="left:470px;width:580px;')}` },
  { d: 4.2, bg: LIGHT, cap: "كروم أو فايرفوكس؟|كبسة وحدة|وبصير عندك", av: [250, 720, 580],
    html: `<div class="btn red" id="ff" style="top:250px">Add to Firefox</div><div class="btn white" id="ch" style="top:475px">Add to Chrome</div><div class="done float" id="added" style="top:640px">✓ Added</div>${cursor("cur3", 780, 360)}` },
  { d: 3.8, bg: RED, cap: "اكتب اسمك|وشو بتدرس", av: [250, 720, 580],
    html: `${win(200, 550, "Set up", `<div class="pad"><label>What's your name?</label><div class="field" id="t1">Sara</div><label>What do you study?</label><div class="field" id="t2">Computing</div></div>`)}<div class="spark s0">★</div><div class="spark s1">★</div>` },
  { d: 3.6, bg: INK, cap: "وحط رابط|الإي ليرنينج تبعك", av: [250, 720, 580],
    html: `${win(245, 440, "Set up", `<div class="pad"><label>Where is your eLearning?</label><div class="field url" id="t3">elearning.htu.edu.jo</div><div class="ok" id="ok5">✓ Allowed</div></div>`)}` },
  { d: 3.4, bg: LIGHT, cap: "والإي آي؟|على كيفك!", av: [250, 720, 580],
    html: `${big("Which AI do you use?", 250, 78)}${tiles(390)}<div id="pick"></div>` },
  { d: 3.8, bg: RED, cap: "ونزل قارئ الفيديو|مرة وحدة بس", av: [250, 720, 580],
    html: `${win(185, 545, "Video reader setup", `<div class="pad term"><div class="ln">✓ Python</div><div class="ln">✓ yt-dlp</div><div class="ln">✓ ffmpeg</div><div class="ln">✓ faster-whisper</div></div><div class="done" id="ready">Setup complete</div>`)}` },
  { d: 6.0, bg: LIGHT, cap: "ليش؟ لأنه بيشتغل|على جهازك إنت|فخصوصيتك محمية|ما في إشي بيطلع لبرا", av: [250, 720, 580],
    html: `<div id="lap"><div id="vid"><b>▶</b></div><div id="arrow">→</div><div id="doc"><i></i><i></i><i></i><i></i></div></div><div id="base"></div><div id="local">🔒 On your device</div>` },
  { d: 3.4, bg: INK, cap: "هلأ افتح مادتك|وتفرج!", av: [250, 720, 580],
    html: `${win(195, 560, "elearning.htu.edu.jo", `<div class="pad"><div class="course" id="course"><em></em><b>My course</b></div><div class="course dim"><em></em><i></i></div></div>`)}${cursor("cur9", 640, 470)}` },
  { d: 4.6, bg: LIGHT, cap: "صفحات وملفات|فيديوهات ومواعيد|كله لحاله!", av: [190, 690, 700],
    html: `${win(230, 490, "CourseLens", `<div class="pad"><div class="h" id="st">Capturing…</div><div class="track"><div id="fill"></div></div><div class="chips"><span>Pages</span><span>Files</span><span>Videos</span><span>Dates</span></div></div>`)}` },
  { d: 4.4, bg: RED, cap: "بس يخلص|اكبس نسخ|وحطه بأي إي آي بتحبه", av: [190, 720, 640],
    html: `<div class="btn white tall" id="copy" style="top:235px">Copy course for AI</div><div class="done float" id="copied" style="top:475px">✓ Copied</div>${tiles(455)}${cursor("cur11", 760, 380)}` },
  { d: 5.5, bg: LIGHT, cap: "وبيصير|يفهّمك المادة|بس دير بالك:|ما بيدرس عنك", av: [250, 730, 560],
    html: `<div id="chat"><div id="msg">Teach me week 1 from my course.</div><div id="rep">Sure! Let's start with the idea, then you try one.</div></div>` },
  { d: 3.5, bg: INK, cap: "يلا!|الرابط بالبايو", av: [160, 690, 760],
    html: `<div id="endeye">${eye(300)}</div>${big("CourseLens", 395, 110, "#fff")}${big('<span dir="rtl">أداة تساعدك تفهم،<br>مو بديل عن مذاكرتك</span>', 540, 58, "#fff")}<div class="spark s0">★</div><div class="spark s1">★</div>` },
];

// timed to audio/voice.mp3: scene starts, then the video end
const B = [0, 2.86, 6.2, 9.65, 13.45, 15.15, 17.1, 19.05, 21.7, 27.25, 29.45, 33.8, 37.6, 41.75, 46];
S.forEach((s, i) => { s.a = B[i]; s.old = s.d; s.d = +(B[i + 1] - B[i]).toFixed(2); });
const DUR = B[B.length - 1];
// when each caption starts and ends in the voice, scene by scene
const SAID = [[[0, .94], [.94, 1.94], [1.94, 2.8]], [[2.98, 4.02], [4.02, 4.94], [4.94, 6.15]], [[6.4, 7.08], [7.08, 7.9], [7.9, 9.55]], [[9.75, 11.45], [11.75, 12.5], [12.5, 13.4]], [[13.6, 14.42], [14.42, 15.1]], [[15.2, 16.02], [16.02, 17.05]], [[17.25, 17.7], [17.7, 19]], [[19.2, 20.38], [20.38, 21.6]], [[21.9, 23.34], [23.34, 24.22], [24.22, 25.9], [25.98, 27.2]], [[27.46, 28.68], [28.68, 29.4]], [[29.5, 31.3], [31.3, 32.52], [32.52, 33.75]], [[34.05, 34.68], [34.68, 35.56], [35.56, 37.55]], [[37.8, 38.16], [38.16, 39.35], [39.45, 40.45], [40.5, 41.7]], [[41.85, 42.3], [42.3, 45.9]]];

// ---- actions: [scene, offset, sound, code]. In code, T is the absolute time.
const acts = [];
const act = (i, o, sfx, code) => acts.push({ i, at: +(S[i].a + (o * S[i].d) / S[i].old).toFixed(2), sfx, code });
const pop = (i, o, sel, sfx = "pop") => { act(i, o, sfx, `tl.fromTo("${sel}", { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(2.2)" }, T);`); };
const tap = (i, o, sel, sfx = "press") => act(i, o, sfx, `tl.to("${sel}", { y: 18, duration: 0.09, repeat: 1, yoyo: true }, T);`);
const glide = (i, o, id, x, y) => act(i, o, "whoosh-short", `tl.from("#${id}", { x: ${x}, y: ${y}, duration: 0.55, ease: "power3.out" }, T);`);
// avatar moves: entrance from an offset, then hops to new places
const enter = (i, from) => act(i, 0.02, null, `tl.fromTo("#a${i}", ${JSON.stringify(from)}, { x: 0, y: 0, scale: 1, rotation: 0, duration: 0.4, ease: "back.out(1.5)" }, T);`);
const move = (i, o, to, sfx = "whoosh-short") => act(i, o, sfx, `tl.to("#a${i}", ${JSON.stringify({ duration: 0.45, ease: "back.out(1.4)", ...to })}, T);`);
const hop = (i, o, sfx = "pop") => act(i, o, sfx, `tl.to("#a${i}", { y: "-=60", duration: 0.16, ease: "power2.out", repeat: 1, yoyo: true }, T);`);

const settle = () => acts.filter((a) => a.code.includes('"-=60"')).forEach((h) => {
  const ends = acts.filter((m) => m !== h && m.i === h.i && m.code.includes(`tl.to("#a${h.i}"`) && m.at <= h.at).map((m) => m.at + 0.47);
  h.at = +Math.max(h.at, ...ends).toFixed(2);
});

// 0 hook: something new about every second
act(0, 0.55, "pop", `tl.to("#bio", { scale: 1.1, duration: 0.18, repeat: 1, yoyo: true }, T);`);
glide(0, 1.0, "cur0", 250, 400); tap(0, 1.7, "#bio", "click");
move(0, 1.9, { scale: 0.62, x: -200, y: 40, rotation: -6 });
move(0, 3.0, { scale: 0.8, x: 160, y: 0, rotation: 5 }); hop(0, 3.6);
// 1 name reveal
enter(1, { y: 700, x: 0 });
act(1, 0.25, "open", `tl.fromTo("#bigeye", { scaleY: 0.03 }, { scaleY: 1, duration: 0.5, ease: "back.out(2)" }, T);`);
act(1, 1.1, "pop", `tl.fromTo("#name", { opacity: 0, y: 90 }, { opacity: 1, y: 0, duration: 0.3 }, T);`);
move(1, 1.9, { x: -210, rotation: -7 }); move(1, 3.0, { x: 210, rotation: 7 });
// 2 the old way
enter(2, { x: 700 });
act(2, 0.2, "dead", `tl.from("#cave", { x: -700, duration: 0.45, ease: "back.out(1.4)" }, T);`);
for (let k = 0; k < 6; k++) act(2, 0.6 + k * 0.28, k % 2 ? null : "pops", `tl.fromTo("#sc2 .p${k}", { x: ${k % 2 ? 700 : -700}, y: -500, rotation: ${k * 50} }, { x: ${(k * 67) % 280}, y: ${380 - k * 20}, rotation: ${((k * 53) % 40) - 20}, opacity: 1, duration: 0.3, ease: "power3.out" }, T);`);
pop(2, 2.3, "#shock", "impact-bass-1");
move(2, 2.4, { x: -60, y: 30, scale: 1.18, rotation: -4 });
act(2, 3.0, "gone", `tl.to("#sc2 .paper", { x: "+=900", rotation: "+=200", duration: 0.5, stagger: 0.04, ease: "power3.in" }, T);`);
act(2, 3.2, null, `tl.fromTo("#bone", { rotation: 14, transformOrigin: "0% 100%" }, { rotation: -22, duration: 0.2, repeat: 3, yoyo: true }, T);`);
// 3 browser + install
enter(3, { x: -800 });
glide(3, 0.5, "cur3", 300, 300); tap(3, 1.15, "#ff", "click");
move(3, 1.6, { x: -200, rotation: -6 });
act(3, 2.0, "whoosh-short", `tl.to("#cur3", { y: 215, duration: 0.4 }, T);`); tap(3, 2.45, "#ch", "click");
pop(3, 3.0, "#added", "chime"); move(3, 3.1, { x: 180, rotation: 6 });
// 4 name and major
enter(4, { y: 700 });
act(4, 0.45, "tick", `tl.fromTo("#t1", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.7, ease: "steps(5)" }, T);`);
move(4, 1.3, { x: -200, rotation: -8 });
act(4, 1.8, "tick", `tl.fromTo("#t2", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 0.8, ease: "steps(9)" }, T);`);
pop(4, 2.7, "#sc4 .s0", "ping"); pop(4, 2.95, "#sc4 .s1", null); move(4, 2.8, { x: 190, rotation: 8 });
// 5 eLearning address
enter(5, { x: 800, rotation: 20 });
act(5, 0.5, "tick", `tl.fromTo("#t3", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: 1.2, ease: "steps(20)" }, T);`);
move(5, 1.2, { x: -190, rotation: -6 });
pop(5, 2.0, "#ok5", "chime"); hop(5, 2.2); move(5, 2.8, { x: 0, scale: 1.14, rotation: 0 });
// 6 pick the AI
enter(6, { y: 700, rotation: -15 });
act(6, 0.2, "pops", `tl.fromTo("#sc6 .ai", { scale: 0 }, { scale: 1, duration: 0.3, stagger: 0.12, ease: "back.out(2)" }, T);`);
move(6, 1.2, { x: -200, rotation: -8 });
pop(6, 1.8, "#pick", "ai"); move(6, 2.3, { x: 210, rotation: 8 }); hop(6, 2.9);
// 7 reader
enter(7, { x: -800 });
for (let k = 0; k < 4; k++) act(7, 0.4 + k * 0.42, "tick", `tl.fromTo("#sc7 .ln:nth-child(${k + 1})", { opacity: 0, x: -60 }, { opacity: 1, x: 0, duration: 0.2 }, T);`);
move(7, 1.4, { x: 200, rotation: 6 });
pop(7, 2.3, "#ready", "chime"); move(7, 2.6, { x: -180, rotation: -6 }); hop(7, 3.3);
// 8 why it is local
enter(8, { y: 700 });
act(8, 0.2, "merge", `tl.from("#lap, #base", { y: -800, duration: 0.45, ease: "back.out(1.3)" }, T);`);
move(8, 1.3, { x: -200, rotation: -7 });
pop(8, 1.7, "#local", "privacy");
act(8, 2.8, "whoosh-short", `tl.fromTo("#arrow", { x: -70, opacity: 0 }, { x: 0, opacity: 1, duration: 0.35 }, T);`);
move(8, 3.0, { x: 200, rotation: 7 });
act(8, 3.2, "scan", `tl.fromTo("#doc i", { scaleX: 0 }, { scaleX: 1, duration: 0.3, stagger: 0.25 }, T);`);
move(8, 4.5, { x: 0, scale: 1.16, rotation: 0 }); tap(8, 5.2, "#local", "ping");
// 9 open the course
enter(9, { x: 800 });
glide(9, 0.7, "cur9", 300, 300); move(9, 1.2, { x: -190, rotation: -6 });
tap(9, 1.7, "#course", "moodle"); move(9, 2.4, { x: 0, scale: 1.2, rotation: 0 });
// 10 capture
enter(10, { y: 700 });
act(10, 0.3, "scan", `tl.fromTo("#fill", { scaleX: 0.04 }, { scaleX: 1, duration: 3.2, ease: "none" }, T);`);
act(10, 0.35, null, `tl.fromTo("#st", { opacity: 1 }, { opacity: 0.35, duration: 0.3, repeat: 9, yoyo: true }, T);`);
for (let k = 0; k < 4; k++) pop(10, 0.7 + k * 0.62, `#sc10 .chips span:nth-child(${k + 1})`, "pop");
move(10, 1.4, { x: -170, rotation: -7 }); move(10, 2.7, { x: 170, rotation: 7 });
act(10, 3.6, "chime", `tl.set("#st", { textContent: "Done ✓", color: "${GREEN}" }, T);`); move(10, 3.7, { x: 0, rotation: 0, scale: 1.1 });
// 11 copy and paste
enter(11, { x: -800 });
glide(11, 0.35, "cur11", 260, 300); tap(11, 1.0, "#copy", "click");
pop(11, 1.3, "#copied", "prompt"); move(11, 1.7, { x: 230, rotation: 7 });
act(11, 2.5, "pops", `tl.to("#copied, #cur11", { opacity: 0, duration: 0.15 }, T); tl.fromTo("#sc11 .ai", { opacity: 0, scale: 0 }, { opacity: 1, scale: 1, duration: 0.3, stagger: 0.12, ease: "back.out(2)" }, T);`);
move(11, 3.3, { x: 0, rotation: 0, scale: 1.1 });
// 12 it teaches you
enter(12, { y: 700 });
pop(12, 0.3, "#msg", "click"); move(12, 1.0, { x: -200, rotation: -6 });
pop(12, 1.7, "#rep", "ai"); move(12, 2.6, { x: 200, rotation: 6 });
move(12, 4.0, { x: 0, rotation: 0, scale: 1.18 }); hop(12, 4.8);
// 13 end
enter(13, { y: 800, scale: 0.4 });
act(13, 0.15, "end", `tl.fromTo("#endeye", { scale: 0.3, rotation: -20 }, { scale: 1, rotation: 0, duration: 0.45, ease: "back.out(2)" }, T);`);
move(13, 1.0, { x: -90, rotation: -6 }, null); pop(13, 1.6, "#sc13 .s0", "ping"); pop(13, 1.85, "#sc13 .s1", null);
move(13, 2.1, { x: 80, rotation: 6 }, null); hop(13, 2.8, null);

settle();
// something new at least every 2.5 s, or the build fails
const beats = [...S.map((s) => s.a), ...acts.map((a) => a.at), DUR].sort((a, b) => a - b);
const gap = Math.max(...beats.slice(1).map((b, i) => b - beats[i]));
if (gap > 2.5) throw new Error("still moment of " + gap.toFixed(2) + " s");

const chunks = [];
S.forEach((s, i) => {
  const parts = s.cap.split("|");
  if (parts.length !== SAID[i].length) throw new Error("caption count in scene " + i);
  parts.forEach((p, j) => {
    const [from, to] = SAID[i][j], words = p.split(" "), wl = words.join("").length, d = Math.min(to - from, 1.6);
    let w = from;
    chunks.push({ from, to, top: i === 13 ? 1340 : 1300, words: words.map((x) => { const r = [x, +w.toFixed(2), +((d * x.length) / wl).toFixed(2)]; w += r[2]; return r; }) });
  });
});

const LEN = { ai: 1.6, chime: 1.33, click: 0.36, dead: 0.9, end: 3.4, gone: 1.2, "impact-bass-1": 1.2, merge: 0.9, moodle: 0.7, open: 1.6, ping: 1.0, pop: 0.6, pops: 1.0, press: 0.3, privacy: 1.6, prompt: 1.4, scan: 1.4, tick: 0.57, "whoosh-short": 0.55 };
const VOL = { "whoosh-short": 0.18, pop: 0.25, "impact-bass-1": 0.22 };
const audio = [`<audio id="bed" src="audio/music-bed.mp3" data-start="0" data-duration="32" data-volume="0.14"></audio>`, `<audio id="voice" src="audio/voice.mp3" data-start="0" data-duration="43.8" data-volume="1"></audio>`, `<audio id="bed2" src="audio/music-bed.mp3" data-start="32" data-duration="${Math.min(32, DUR - 32).toFixed(2)}" data-volume="0.14"></audio>`]
  .concat(S.slice(1).map((s, i) => `<audio id="w${i}" src="audio/whoosh.mp3" data-start="${(s.a - 0.12).toFixed(2)}" data-duration="0.35" data-volume="0.3"></audio>`))
  .concat(acts.filter((a) => a.sfx).map((a, k) => `<audio id="x${k}" src="assets/sfx/${a.sfx}.mp3" data-start="${a.at}" data-duration="${Math.min(LEN[a.sfx], DUR - a.at).toFixed(2)}" data-volume="${VOL[a.sfx] || 0.28}"></audio>`));

writeFileSync("index.html", `<!doctype html>
<html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=1080, height=1920"><title>CourseLens how-to reel</title>
<style>
@font-face{font-family:Readex;src:url(assets/fonts/readex-pro-arabic-wght-normal.woff2);font-weight:100 900;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
@font-face{font-family:Readex;src:url(assets/fonts/readex-pro-latin-wght-normal.woff2);font-weight:100 900;unicode-range:U+0000-00FF,U+2000-206F,U+2190-21FF,U+2700-27BF}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden;background:${LIGHT}}
#root{position:relative;width:1080px;height:1920px;overflow:hidden;font-family:Readex,sans-serif;color:${INK}}
.clip{position:absolute;inset:0;overflow:hidden}.in,.safe{position:absolute;inset:0}.safe{transform-origin:0 0;transform:translate(119px,106px) scale(.78)}
.av,.ai,.cur,.paper,.spark{position:absolute}.av{image-rendering:pixelated;z-index:3;-webkit-mask-image:linear-gradient(#000 86%,transparent 100%);mask-image:linear-gradient(#000 86%,transparent 100%);filter:drop-shadow(6px 0 0 #fff) drop-shadow(-6px 0 0 #fff) drop-shadow(0 -6px 0 #fff)}.av img,.av div{image-rendering:pixelated}
.cur{z-index:6}
.big{position:absolute;left:20px;width:1040px;text-align:center;font-weight:800;line-height:1.3}
.win{position:absolute;left:60px;width:960px;background:#fff;border:9px solid ${INK};border-radius:52px;box-shadow:0 22px 0 ${INK};overflow:hidden;direction:ltr}
.bar{height:100px;border-bottom:8px solid ${INK};background:#e7e8ec;display:flex;align-items:center;gap:18px;padding:0 36px}
.bar i{width:30px;height:30px;border-radius:50%;background:${INK}}.bar i:first-child{background:${RED}}
.bar span{margin-left:20px;font-size:52px;font-weight:700}
.pad{padding:28px 48px}
label{display:block;font-size:48px;font-weight:800;line-height:1.3;margin-bottom:6px}
.field{height:96px;border:7px solid ${INK};border-radius:30px;font-size:54px;font-weight:600;line-height:82px;padding:0 34px;margin-bottom:18px;white-space:nowrap}
.field.url{color:${RED};font-size:62px}
.ok{font-size:54px;font-weight:800;color:${GREEN}}
.h{font-size:66px;font-weight:800}
.btn{position:absolute;left:100px;width:880px;height:180px;border-radius:70px;border:9px solid ${INK};font-size:82px;font-weight:800;display:grid;place-items:center;box-shadow:0 22px 0 ${INK};direction:ltr}
.btn.red{background:${RED};color:#fff}.btn.white{background:#fff}
.btn.tall{left:60px;width:960px;height:200px;font-size:80px}
.done{position:absolute;left:0;right:0;bottom:0;height:124px;background:${GREEN};color:#fff;font-size:64px;font-weight:800;display:grid;place-items:center}
.done.float{left:280px;right:280px;bottom:auto;border-radius:62px;border:8px solid ${INK}}
.term{font-size:50px;font-weight:700;line-height:1.3;padding-top:16px}.ln::first-letter{color:${GREEN}}
.course{display:flex;align-items:center;gap:40px;border:7px solid ${INK};border-radius:36px;padding:28px;margin-bottom:28px;background:#fff}
.course em{width:110px;height:110px;border-radius:28px;background:${RED}}.course b{font-size:66px}
.course.dim{opacity:.35}.course.dim i{width:420px;height:34px;border-radius:17px;background:${INK}}
.track{height:56px;border:7px solid ${INK};border-radius:28px;margin:26px 0 40px;overflow:hidden}
#fill{height:100%;width:100%;background:${RED};transform-origin:0 50%}
.chips{display:flex;gap:18px}.chips span{font-size:46px;font-weight:700;border:6px solid ${INK};border-radius:40px;padding:6px 22px}
.ai{width:210px;text-align:center;font-size:46px;font-weight:700;direction:ltr}
.ai img,.plus{display:block;width:210px;height:210px;padding:40px;object-fit:contain;background:#fff;border:8px solid ${INK};border-radius:56px;box-shadow:0 20px 0 ${INK};margin-bottom:30px}
.plus{padding:0;font-size:130px;line-height:185px}
#pick{position:absolute;left:281px;top:368px;width:254px;height:254px;border:16px solid ${RED};border-radius:74px}
.paper{width:220px;height:270px;background:#fff;border:7px solid ${INK};border-radius:22px;padding:30px;left:430px;top:200px;opacity:0;z-index:4}
.paper i{display:block;height:14px;border-radius:7px;background:#c9cad0;margin-bottom:22px}
.paper em{font-style:normal;font-weight:800;font-size:48px;color:${RED};display:block;text-align:center;direction:rtl}
.spark{font-size:130px;color:#ffd60a;-webkit-text-stroke:7px ${INK};z-index:5}.spark.s0{left:20px;top:720px}.spark.s1{left:930px;top:800px}
#lap{position:absolute;left:90px;top:220px;width:900px;height:420px;background:#fff;border:22px solid ${INK};border-radius:50px}
#base{position:absolute;left:30px;top:640px;width:1020px;height:52px;background:${INK};border-radius:0 0 60px 60px}
#vid{position:absolute;left:50px;top:80px;width:290px;height:220px;border-radius:34px;background:${RED};color:#fff;display:grid;place-items:center;font-size:100px}
#vid b{font-weight:400}
#arrow{position:absolute;left:370px;top:110px;font-size:120px;font-weight:800;width:130px;text-align:center}
#doc{position:absolute;left:520px;top:80px;width:290px;padding-top:12px}#doc i{display:block;height:28px;border-radius:14px;background:${INK};margin-bottom:28px;transform-origin:0 50%}
#local{position:absolute;left:250px;top:615px;width:580px;height:110px;border-radius:55px;background:${GREEN};color:#fff;border:8px solid ${INK};font-size:52px;font-weight:800;display:grid;place-items:center;direction:ltr;z-index:4}
#chat{position:absolute;left:60px;top:240px;width:960px;height:470px;background:#fff;border:9px solid ${INK};border-radius:52px;box-shadow:0 22px 0 ${INK};direction:ltr}
#msg,#rep{position:absolute;width:760px;border-radius:40px;padding:26px 34px;font-size:54px;font-weight:700;line-height:1.3}
#msg{right:30px;top:36px;background:${RED};color:#fff}#rep{left:30px;top:236px;background:#e7e8ec}
#bio{position:absolute;left:90px;top:225px;width:900px;height:220px;background:#fff;border:9px solid ${INK};border-radius:110px;box-shadow:0 22px 0 ${INK};display:flex;align-items:center;justify-content:center;gap:44px;direction:ltr}
#bio b{display:block;font-size:72px;font-weight:800}#bio u{display:block;font-size:50px;font-weight:700;color:${RED};text-underline-offset:10px}
#bigeye{position:absolute;left:130px;top:200px}#endeye{position:absolute;left:390px;top:225px}
.cap{position:absolute;left:40px;width:1000px;text-align:center;direction:rtl;opacity:0}
.cap p{display:inline-block;background:${INK};border:6px solid #fff;border-radius:36px;padding:14px 40px;font-size:70px;font-weight:800;line-height:1.45;color:#fff}
#flash{position:absolute;inset:0;background:#fff;opacity:0}
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-width="1080" data-height="1920" data-duration="${DUR}">
${S.map((s, i) => `<section id="sc${i}" class="clip" data-start="${s.a}" data-duration="${s.d}" data-layout-allow-overflow data-layout-allow-overlap style="z-index:2;background:${s.bg}"><div class="in"><div class="safe">${s.html}${av(i, ...s.av)}</div></div></section>`).join("\n")}
<section id="caps" class="clip" data-start="0" data-duration="${DUR}" data-layout-allow-overlap style="z-index:10"><div class="safe">
${chunks.map((c, i) => `<div class="cap" id="c${i}" style="top:${c.top}px"><p>${c.words.map(([w], j) => `<span id="c${i}w${j}">${w}</span>`).join(" ")}</p></div>`).join("\n")}
</div></section>
<section id="fx" class="clip" data-start="0" data-duration="${DUR}" style="z-index:30;pointer-events:none"><div id="flash"></div></section>
${audio.join("\n")}
</div>
<script src="assets/gsap.min.js"></script>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
const A = ${JSON.stringify(S.map((s) => s.a))}, DUR = ${DUR}, chunks = ${JSON.stringify(chunks)}, P = ${JSON.stringify({ fps: P.fps, track: P.track, cols: P.cols, rows: ROWS })};

const moves = [{ scale: 1.04 }, { scale: 1.8 }, { x: 1080 }, { y: -1920 }, { x: -1080 }, { scale: 0.4, rotation: -8 }, { y: 1920 }, { scale: 2 }, { x: 1080 }, { scale: 0.3 }, { y: -1920 }, { x: -1080 }, { scale: 0.5 }, { scale: 2.2 }];
A.forEach((at, i) => {
  if (i) {
    tl.fromTo("#sc" + i + " .in", { x: 0, y: 0, scale: 1, rotation: 0, ...moves[i] }, { x: 0, y: 0, scale: 1, rotation: 0, duration: 0.28, ease: "power4.out", immediateRender: false }, at);
    tl.fromTo("#flash", { opacity: 0.85 }, { opacity: 0, duration: 0.18, immediateRender: false }, at);
  }
  const end = A[i + 1] || DUR;
  tl.to("#sc" + i, { scale: 1.035, duration: end - at - 0.3, ease: "none" }, at + 0.3);
});

// mouth follows the voice (lipsync.mjs), with a blink every few seconds
const clock = { t: 0 };
const mouths = document.querySelectorAll(".mo"), eyes = document.querySelectorAll(".ey");
const face = () => {
  const i = P.track[Math.floor(clock.t * P.fps)] || 0;
  const pos = (100 * (i % P.cols)) / (P.cols - 1) + "% " + (100 * Math.floor(i / P.cols)) / Math.max(1, P.rows - 1) + "%";
  mouths.forEach((el) => (el.style.backgroundPosition = pos));
  const b = (clock.t + 1.3) % 3.4, k = b < 0.08 ? 0 : b < 0.17 ? 1 : b < 0.25 ? 2 : -1;
  eyes.forEach((el) => { el.style.opacity = k < 0 ? 0 : 1; el.style.backgroundPosition = Math.max(0, k) * 50 + "% 0"; });
};
tl.to(clock, { t: DUR, duration: DUR, ease: "none", onUpdate: face }, 0);
face();

chunks.forEach((c, i) => {
  tl.set("#c" + i, { opacity: 1 }, c.from);
  tl.fromTo("#c" + i + " p", { scale: 0.7 }, { scale: 1, duration: 0.16, ease: "back.out(2.5)", immediateRender: false }, c.from);
  c.words.forEach(([, at, d], j) => { tl.set("#c" + i + "w" + j, { color: "#ffd60a" }, at); if (j < c.words.length - 1) tl.set("#c" + i + "w" + j, { color: "#fff" }, at + d); });
  tl.set("#c" + i, { opacity: 0 }, c.to - 0.01);
});

${acts.map((a) => a.code.replace(/, T\);/g, `, ${a.at});`)).join("\n")}
window.__timelines["main"] = tl;
</script></body></html>
`);
console.log("index.html:", S.length, "scenes,", chunks.length, "captions,", DUR, "s,", acts.filter((a) => a.sfx).length, "sounds, longest still", gap.toFixed(2), "s");
