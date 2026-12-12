import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/readex-pro/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./styles/main.css";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import Lenis from "lenis";
import "../../extension/lib/progress.js"; // the extension's own "time left" wording
import { STRINGS, applyLang, currentLang, switchLang } from "./i18n.js";

gsap.registerPlugin(ScrollTrigger, SplitText, DrawSVGPlugin);

// Paste the store pages here once they are approved; empty ones say "coming soon".
const STORE = { firefox: "https://addons.mozilla.org/firefox/addon/htubridge/", chrome: "https://chromewebstore.google.com/detail/dmpkllkbafggaonlcmbhojnbchcfmmgh" };

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const html = document.documentElement;
const lang = currentLang();
const T = STRINGS[lang];
const rtl = lang === "ar";
const still = matchMedia("(prefers-reduced-motion: reduce)").matches || (import.meta.env.DEV && location.search.includes("still")); // ?still previews reduced motion in dev
const narrow = matchMedia("(max-width: 900px)").matches;
const finePointer = matchMedia("(pointer: fine)").matches;

applyLang(lang);
if (still) html.classList.add("still");

// Language switch and store buttons
$("#langBtn").addEventListener("click", () => switchLang(rtl ? "en" : "ar"));
$$("[data-store]").forEach((a) => {
  const url = STORE[a.dataset.store];
  if (url) a.href = url;
  else { a.textContent = T["soon." + a.dataset.store]; a.setAttribute("aria-disabled", "true"); }
});
if (!STORE.firefox && !STORE.chrome) $("#storeNote").textContent = T["store.note"];

// Smooth scrolling (off for reduced motion), feeding ScrollTrigger.
let lenis = null;
if (!still) {
  lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 1 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  if (import.meta.env.DEV) window.__lenis = lenis; // lets tests jump to exact scroll points
}
$$("[data-scroll]").forEach((a) => a.addEventListener("click", (e) => {
  const target = $(a.getAttribute("href"));
  if (!target) return;
  e.preventDefault();
  if (lenis) lenis.scrollTo(target, { duration: 1.6 });
  else target.scrollIntoView();
}));

const nav = $(".nav");
ScrollTrigger.create({ start: 60, end: "max", onToggle: (s) => nav.classList.toggle("solid", s.isActive) });

// ---------- The bridge ----------
const canvas = $("#bridge");
const bridgeState = { build: still ? 1 : 0, journey: 0, visible: true };
let bridge = null;

function hasWebGL() {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch (e) { return false; }
}

// Loads the 3D scene. `step(n)` adds n percent to the loader as each part really finishes.
async function startBridge(step) {
  if (!hasWebGL()) { html.classList.add("no-webgl"); step(60); return; }
  try {
    const { createBridge } = await import("./bridge3d.js");
    step(35);
    await fontsLoaded; // the paper sheets draw their titles with the page fonts
    bridge = createBridge(canvas, { mobile: narrow });
    bridge.build = 0;
    bridge.render(performance.now()); // first frame compiles the shaders, the slow part
    step(25);
  } catch (e) {
    html.classList.add("no-webgl");
    step(60);
    return;
  }
  const draw = () => {
    if (!bridgeState.visible) return;
    bridge.build = bridgeState.build;
    bridge.journey = bridgeState.journey;
    bridge.render(performance.now());
  };
  if (still) { draw(); return; }
  gsap.ticker.add(draw);
  let timer;
  addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(() => bridge.resize(), 120); });
}

// ---------- Intro and hero ----------
function splitHero() {
  return $$(".hero-title .line").map((line) => SplitText.create(line, { type: rtl ? "words" : "words,chars", mask: rtl ? "words" : "chars" }));
}

function hero() {
  const pieces = splitHero().flatMap((s) => (rtl ? s.words : s.chars));
  gsap.timeline({ defaults: { ease: "expo.out" } })
    .from(pieces, { yPercent: 110, duration: 1.1, stagger: rtl ? 0.06 : 0.025 })
    .from(".hero-foot > *", { y: 30, autoAlpha: 0, duration: 0.9, stagger: 0.1 }, "-=.8")
    .from(".nav", { autoAlpha: 0, y: -20, duration: 0.8 }, "<")
    .to(bridgeState, { build: 1, duration: 2.6, ease: "power2.inOut" }, 0);

  // Leaving the hero: Latin letters stretch wide, Arabic words lift away.
  const trigger = { trigger: "#top", start: "top top", end: "bottom top", scrub: true };
  if (rtl) gsap.to(".hero-title", { yPercent: -25, autoAlpha: 0, ease: "none", scrollTrigger: trigger });
  else gsap.to(pieces, { fontStretch: "125%", ease: "none", stagger: { each: 0.02, from: "start" }, scrollTrigger: trigger });
  gsap.to(".hero-foot", { autoAlpha: 0, y: -40, ease: "none", scrollTrigger: { ...trigger, end: "50% top" } });
}

// ---------- The crossing ----------
function crossing() {
  const caps = $$(".captions li");
  const readout = $("#readout");
  const fill = $("#readoutFill");
  let shown = 0;
  gsap.set(caps, { autoAlpha: 0 });
  gsap.set(caps[0], { autoAlpha: 1 });

  // Arabic counts change form with the number: 1 and 2 have their own words, 3 to 10 take the plural.
  const arLeft = (s) => {
    if (!s) return "على وشك الانتهاء";
    if (s < 60) {
      const n = Math.max(5, Math.ceil(s / 5) * 5);
      return "يتبقى حوالي " + n + (n <= 10 ? " ثوانٍ" : " ثانية");
    }
    const m = Math.round(s / 60);
    return m === 1 ? "يتبقى حوالي دقيقة" : m === 2 ? "يتبقى حوالي دقيقتين" : "يتبقى حوالي " + m + (m <= 10 ? " دقائق" : " دقيقة");
  };
  const update = (c) => {
    const done = Math.round(Math.min(1, Math.max(0, (c - 0.04) / 0.82)) * 42);
    const secs = HTProgress.secondsLeft(1, done, 42, 1 + done * 2100);
    readout.textContent = done >= 42 ? T["cross.ready"]
      : done === 0 ? "0 / 42"
      : rtl ? "الصفحة " + done + " من 42، " + arLeft(secs)
      : "Page " + done + " of 42, " + HTProgress.label(secs);
    fill.style.width = (done / 42) * 100 + "%";
    const idx = c < 0.2 ? 0 : c < 0.5 ? 1 : c < 0.8 ? 2 : 3;
    if (idx !== shown) {
      gsap.to(caps[shown], { autoAlpha: 0, y: -24, duration: 0.4, ease: "power2.in" });
      gsap.fromTo(caps[idx], { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: "expo.out", delay: 0.15 });
      shown = idx;
    }
  };
  update(0);

  ScrollTrigger.create({ trigger: "#top", start: "top top", end: "bottom top", onUpdate: (s) => { bridgeState.journey = s.progress; } });
  ScrollTrigger.create({
    trigger: "#crossing", start: "top top", end: "bottom bottom",
    onUpdate: (s) => { bridgeState.journey = 1 + s.progress; update(s.progress); },
  });
  // Stop drawing once the crossing has scrolled away.
  ScrollTrigger.create({
    trigger: "#crossing", start: "bottom top",
    onEnter: () => { bridgeState.visible = false; gsap.set(canvas, { autoAlpha: 0 }); },
    onLeaveBack: () => { bridgeState.visible = true; gsap.set(canvas, { autoAlpha: 1 }); },
  });
}

// ---------- The file, panned sideways ----------
function filePan() {
  if (narrow) return;
  const section = $("#file");
  const track = $("#panTrack");
  const distance = () => Math.max(0, track.scrollWidth - innerWidth);
  const setHeight = () => { section.style.height = distance() + innerHeight + "px"; };
  setHeight();
  ScrollTrigger.addEventListener("refreshInit", setHeight);
  const pan = gsap.to(track, {
    x: () => (rtl ? distance() : -distance()), ease: "none",
    scrollTrigger: { trigger: section, start: "top top", end: "bottom bottom", scrub: true, invalidateOnRefresh: true },
  });
  if (rtl) return;
  $$(".panel .word").forEach((word) => {
    const split = SplitText.create(word, { type: "chars", mask: "chars" });
    gsap.from(split.chars, {
      yPercent: 100, stagger: 0.03, duration: 0.9, ease: "expo.out",
      scrollTrigger: { trigger: word, containerAnimation: pan, start: "left 85%", toggleActions: "play none none reverse" },
    });
  });
}

// ---------- Ask: the reply streams in ----------
function ask() {
  const msgs = $$("#chat .msg");
  const replies = $$("#chat .msg.ai span").map((s) => SplitText.create(s, { type: "words" }));
  gsap.set(msgs, { autoAlpha: 0, y: 20 });
  replies.forEach((r) => gsap.set(r.words, { autoAlpha: 0 }));
  const tl = gsap.timeline({ paused: true });
  tl.to(msgs[0], { autoAlpha: 1, y: 0, duration: 0.6, ease: "expo.out" });
  replies.forEach((r, i) => {
    tl.to(msgs[i + 1], { autoAlpha: 1, y: 0, duration: 0.5, ease: "expo.out" }, "+=.35")
      .to(r.words, { autoAlpha: 1, duration: 0.05, stagger: 0.045 }, "<.2");
  });
  ScrollTrigger.create({ trigger: "#chat", start: "top 75%", once: true, onEnter: () => tl.play() });
}

// ---------- Features: picture follows the cursor ----------
function features() {
  if (narrow || !finePointer) return;
  const box = $("#cursorImg");
  const img = box.querySelector("img");
  const x = gsap.quickTo(box, "x", { duration: 0.6, ease: "power3" });
  const y = gsap.quickTo(box, "y", { duration: 0.6, ease: "power3" });
  let px = -1, py = -1, current = null;
  // The picture follows whichever row is really under the mouse. Checked on every move AND every
  // scroll, because scrolling with a still mouse moves the rows without any "leave" event.
  const sync = () => {
    const hit = px < 0 ? null : document.elementFromPoint(px, py);
    const li = hit ? hit.closest("#featIndex li") : null;
    if (li === current) return;
    current = li;
    if (li) {
      img.src = li.dataset.img;
      gsap.to(box, { autoAlpha: 1, scale: 1, rotate: rtl ? 3 : -3, duration: 0.5, ease: "expo.out", overwrite: "auto" });
    } else {
      gsap.to(box, { autoAlpha: 0, scale: 0.85, duration: 0.35, overwrite: "auto" });
    }
  };
  addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; x(px); y(py); sync(); }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { px = py = -1; sync(); });
  addEventListener("blur", () => { px = py = -1; sync(); });
  if (lenis) lenis.on("scroll", sync);
}

// ---------- Privacy: words fill in as you read ----------
function manifesto() {
  const words = $$(".m-line").flatMap((l) => SplitText.create(l, { type: "words", wordsClass: "w" }).words);
  gsap.to(words, {
    color: "#121216", ease: "none", stagger: 0.1,
    scrollTrigger: { trigger: ".manifesto", start: "top 65%", end: "bottom 75%", scrub: true },
  });
}

// ---------- Questions: smooth open and close ----------
function faq() {
  $$("details").forEach((d) => {
    const body = d.querySelector(".a");
    let busy = false; // ignore clicks while it is opening or closing
    d.querySelector("summary").addEventListener("click", (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      const done = () => { busy = false; gsap.set(body, { clearProps: "height" }); ScrollTrigger.refresh(); };
      if (d.open) {
        gsap.to(body, { height: 0, duration: 0.45, ease: "power3.inOut", onComplete: () => { d.open = false; done(); } });
      } else {
        d.open = true;
        gsap.from(body, { height: 0, duration: 0.55, ease: "expo.out", onComplete: done });
      }
    });
  });
}

// ---------- Finale: the logo draws again, the wordmark rises ----------
function fitWordmark() {
  const el = $(".wordmark");
  el.style.fontSize = "100px";
  const width = $(".finale").clientWidth - 2 * parseFloat(getComputedStyle($(".finale")).paddingInlineStart);
  el.style.fontSize = Math.floor((100 * width) / el.scrollWidth) + "px";
}
function finale() {
  fitWordmark();
  addEventListener("resize", fitWordmark);
  if (still) return;
  const split = SplitText.create(".wordmark", { type: "chars", mask: "chars" });
  gsap.timeline({ scrollTrigger: { trigger: ".finale", start: "top 70%", once: true } })
    .from(".end-mark path", { drawSVG: "0%", duration: 0.8, stagger: 0.1, ease: "power3.inOut" })
    .from(split.chars, { yPercent: 100, duration: 1.2, stagger: 0.04, ease: "expo.out" }, "-=.3");
}

// ---------- Loader: a real percentage; the logo draws as things load ----------
const loader = $("#loader");
const pctEl = $("#loaderPct");
const shown = { v: 0 };
let target = 0;
const logoDraw = gsap.timeline({ paused: true, defaults: { ease: "none" } })
  .from("#loader .i-tower", { drawSVG: "0% 0%", duration: 4, stagger: 0.5 })
  .from("#loader .i-deck", { drawSVG: "50% 50%", duration: 1.5 })
  .from("#loader .i-cable", { drawSVG: "0%", duration: 3 })
  .from("#loader .i-hanger", { drawSVG: "0%", duration: 1 });
let finished;
const allDone = new Promise((r) => { finished = r; });
function step(n) {
  target = Math.min(100, target + n);
  gsap.to(shown, {
    v: target, duration: still ? 0 : 0.7, ease: "power2.out", overwrite: true,
    onUpdate: () => { pctEl.textContent = Math.round(shown.v); logoDraw.progress(shown.v / 100); },
    onComplete: () => { if (shown.v >= 100) finished(); },
  });
}

// The fonts this language really uses; the loader waits for them so nothing swaps later.
const faces = ['800 100px "Archivo Variable"', '400 18px "Archivo Variable"', '400 14px "JetBrains Mono Variable"'];
if (rtl) faces.push('700 100px "Readex Pro Variable"', '400 18px "Readex Pro Variable"');
const fontsLoaded = Promise.all(faces.map((f) => document.fonts.load(f, rtl ? "مساقك HTU" : "HTU").catch(() => {}).then(() => step(30 / faces.length))));
const pageLoaded = new Promise((r) => (document.readyState === "complete" ? r() : addEventListener("load", r, { once: true }))).then(() => step(10));

history.scrollRestoration = "manual"; // every visit starts at the top, where the story starts
scrollTo(0, 0);
if (lenis) lenis.stop();

// Nothing behind the loader can take keyboard focus until the page is shown.
const behind = [$(".nav"), $("#main"), $(".foot")];
behind.forEach((el) => { el.inert = true; });
const started = performance.now();
Promise.race([
  Promise.all([fontsLoaded, pageLoaded, startBridge(step)]),
  new Promise((r) => setTimeout(r, 12000)), // a slow network still gets a page
]).then(() => step(100));

allDone.then(async () => {
  // Never flash: keep the loader up briefly even when everything is cached.
  const wait = still ? 0 : Math.max(0, 600 - (performance.now() - started));
  await new Promise((r) => setTimeout(r, wait));
  if (!still) {
    hero();
    crossing();
    filePan();
    ask();
    features();
    manifesto();
    faq();
  } else {
    // Static and complete: final states, nothing pinned.
    $("#readout").textContent = T["cross.ready"];
    $("#readoutFill").style.width = "100%";
  }
  finale();
  ScrollTrigger.refresh();
  behind.forEach((el) => { el.inert = false; });
  if (still) { loader.hidden = true; return; }
  gsap.timeline()
    .to(".loader-pct", { autoAlpha: 0, duration: 0.3 })
    .to(loader, { clipPath: "inset(0 0 100% 0)", duration: 0.9, ease: "expo.inOut" }, "-=.1")
    .add(() => { loader.hidden = true; lenis.start(); });
  // Warm up the feature pictures so the first hover is instant.
  $$("#featIndex li").forEach((li) => { new Image().src = li.dataset.img; });
});

// Crossing the phone/desktop breakpoint changes the whole layout; rebuild cleanly.
matchMedia("(max-width: 900px)").addEventListener("change", () => location.reload());
