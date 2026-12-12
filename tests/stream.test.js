// The recording page reader (content/stream.js): Stream draws only the rows near
// the scroll position, so the reader scrolls and merges. The fake page below has
// the same ids and aria numbers as the real one (checked live on a real recording).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const SRC = fs.readFileSync(path.join(__dirname, "..", "extension", "content", "stream.js"), "utf8");
const api = require("../extension/content/stream.js");

const ENTRIES = [
  { sec: 0, who: "Speaker 1", text: "Speaker 1 started transcription", system: true },
  { sec: 9, who: "Speaker 1", text: "Salaam alaikum. Today we start OSPF." },
  { sec: 32, who: "", text: "Declaration for." },
  { sec: 54, who: "Speaker 2", text: "Can we use a default route?" },
  { sec: 3725, who: "", text: "Yes, advertise it with default-information originate." },
  { sec: 3790, who: "Speaker 1", text: "Speaker 1 stopped transcription", system: true },
];
const words = (sec) => (sec >= 3600 ? Math.floor(sec / 3600) + " hour " : "") + Math.floor((sec % 3600) / 60) + " minutes " + (sec % 60) + " seconds";

// pageWith(window of rows): rows [from, to) are drawn; scrolling moves the window.
function page({ perScreen = 3, withButton = false, noPanel = false } = {}) {
  const dom = new JSDOM("<html><head><title>NW AB-Meeting Recording.mp4</title></head><body><button aria-label=\"Read transcript\" id=\"open\"></button><div id=\"host\"></div></body></html>", { url: "https://x.sharepoint.com/stream.aspx", runScripts: "outside-only" });
  const doc = dom.window.document;
  const host = doc.getElementById("host");
  const draw = (panel, box, from) => {
    box.innerHTML = "";
    ENTRIES.slice(from, from + perScreen).forEach((e, i) => {
      const n = from + i;
      const li = doc.createElement("div"); li.id = "listItem-" + n; li.textContent = (e.who ? e.who + " " : "@1 ") + words(e.sec) + " " + e.text;
      if (e.who) { const h = doc.createElement("div"); h.id = "itemHeader-" + n; h.textContent = e.who + " " + words(e.sec) + " 0:09"; li.appendChild(h); }
      const sub = doc.createElement("div"); sub.id = "sub-entry-" + n; sub.setAttribute("aria-posinset", String(n + 1)); sub.setAttribute("aria-setsize", String(ENTRIES.length)); sub.textContent = e.text;
      li.appendChild(sub);
      box.appendChild(li);
    });
  };
  const openPanel = () => {
    const panel = doc.createElement("div"); panel.setAttribute("aria-label", "Transcript"); panel.setAttribute("role", "complementary");
    const box = doc.createElement("div"); box.style.overflowY = "auto";
    let top = 0;
    Object.defineProperty(box, "scrollHeight", { get: () => 6000 });
    Object.defineProperty(box, "clientHeight", { get: () => 600 });
    Object.defineProperty(box, "scrollTop", { get: () => top, set: (v) => { top = Math.max(0, Math.min(v, 5400)); draw(panel, box, Math.min(ENTRIES.length - perScreen, Math.floor(top / 1000))); } });
    panel.appendChild(box); host.appendChild(panel); draw(panel, box, 0);
  };
  if (!noPanel && !withButton) openPanel();
  if (withButton) doc.getElementById("open").addEventListener("click", () => setTimeout(openPanel, 20));
  return { dom, doc, win: dom.window };
}

test("times and speakers come out of the row text", () => {
  assert.equal(api.secondsOf("Speaker 1 0 minutes 9 seconds 0:09"), 9);
  assert.equal(api.secondsOf("@1 1 hour 2 minutes 5 seconds hello"), 3725);
  assert.equal(api.secondsOf("no time here"), -1);
  assert.equal(api.clock(9), "0:09");
  assert.equal(api.clock(3725), "1:02:05");
  assert.equal(api.speakerOf("Speaker 2 0 minutes 54 seconds 0:54"), "Speaker 2");
});

test("it scrolls the panel and gets every row in order, once", async () => {
  const { doc, win } = page({ perScreen: 3 });
  const r = await api.readTranscript(doc, win, { scroll_delay_ms: 0, panel_wait_ms: 50 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, [
    "[0:09] Speaker 1: Salaam alaikum. Today we start OSPF.",
    "[0:32] Speaker 1: Declaration for.",
    "[0:54] Speaker 2: Can we use a default route?",
    "[1:02:05] Speaker 2: Yes, advertise it with default-information originate.",
  ]);
  assert.equal(r.note, "");
});

test("one speaker only: no label on every line", () => {
  const lines = api.toLines([{ pos: 1, text: "hello", sec: 5, speaker: "Speaker 1" }, { pos: 2, text: "again", sec: 70, speaker: "" }]);
  assert.deepEqual(lines, ["[0:05] hello", "[1:10] again"]);
});

test("the panel is opened with the Read transcript button when it is closed", async () => {
  const { doc, win } = page({ withButton: true });
  const r = await api.readTranscript(doc, win, { scroll_delay_ms: 0, panel_wait_ms: 2000 });
  assert.equal(r.lines.length, 4);
});

test("a recording without a transcript says so instead of failing", async () => {
  const { doc, win } = page({ noPanel: true });
  const r = await api.readTranscript(doc, win, { scroll_delay_ms: 0, panel_wait_ms: 60 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, []);
  assert.match(r.note, /No transcript found/);
});

test("a very long transcript is cut at a line end and says so", async () => {
  const { doc, win } = page({ perScreen: 6 });
  const r = await api.readTranscript(doc, win, { scroll_delay_ms: 0, text_chars: 100 });
  assert.ok(r.lines.join("\n").length <= 100);
  assert.match(r.note, /shortened/i);
});

test("the page script answers only the extension's own message, once per ask", async () => {
  const { dom, win } = page({ perScreen: 6 });
  const handlers = [];
  win.chrome = { runtime: { onMessage: { addListener: (fn) => handlers.push(fn) } } };
  win.eval(SRC);
  assert.equal(handlers.length, 1);
  const ask = (msg) => new Promise((resolve) => { const keep = handlers[0](msg, {}, resolve); if (!keep) resolve(null); });
  assert.equal(await ask({ action: "somethingElse" }), null, "ignores other messages");
  const r = await ask({ action: "streamTranscript", options: { scroll_delay_ms: 0 } });
  assert.equal(r.ok, true);
  assert.equal(r.lines.length, 4);
  assert.equal(r.title, "NW AB-Meeting Recording.mp4");
  dom.window.close();
});

test("the reader makes no network request and touches no cookie or token", () => {
  assert.doesNotMatch(SRC, /fetch\(|XMLHttpRequest|document\.cookie|localStorage|sessionStorage|access_token|Authorization/);
});

test("a row seen first without its header and later with it keeps the time and speaker", () => {
  const lines = api.toLines([
    { pos: 2, text: "first", sec: -1, speaker: "" },
    { pos: 2, text: "first", sec: 9, speaker: "Speaker 1" },
    { pos: 3, text: "second", sec: 40, speaker: "" },
  ]);
  assert.deepEqual(lines, ["[0:09] first", "[0:40] second"]);
});
