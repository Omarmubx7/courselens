// Reads the transcript that Microsoft Stream already made for a meeting recording.
// It runs on the recording page only when the extension asks for it (the service
// worker opens the page in the student's own signed-in browser and sends one
// message). Nothing here fetches anything, reads a token or touches a cookie: it
// reads the transcript panel the student would see, scrolling it like a person.
(function () {
  "use strict";

  const DEFAULTS = { panel_label: "Transcript", open_button: "read transcript", panel_wait_ms: 20000, scroll_delay_ms: 300, max_steps: 400, text_chars: 60000 };

  const num = (m, i) => (m && m[i] ? Number(m[i]) : 0);
  // "Speaker 1 0 minutes 9 seconds 0:09" or "@1 1 hour 2 minutes 5 seconds ..." -> seconds, or -1 when unknown.
  function secondsOf(s) {
    const m = /(?:(\d+) hours? )?(?:(\d+) minutes? )?(\d+) seconds?/i.exec(s || "");
    return m ? num(m, 1) * 3600 + num(m, 2) * 60 + num(m, 3) : -1;
  }
  function clock(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const two = (n) => String(n).padStart(2, "0");
    return h ? h + ":" + two(m) + ":" + two(s) : m + ":" + two(s);
  }
  // The header row ("Speaker 1 0 minutes 9 seconds 0:09") starts with who is talking.
  function speakerOf(head) {
    const m = /^(.*?)\s+\d+\s+(?:hours?|minutes?|seconds?)\b/i.exec((head || "").replace(/\s+/g, " ").trim());
    return m ? m[1].trim() : "";
  }
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const isSystemLine = (t) => /\b(started|stopped) transcription\.?$/i.test(t);

  // What is drawn right now. Stream only draws the rows near the scroll position.
  function readRows(root) {
    const rows = [];
    let setSize = 0;
    root.querySelectorAll("[id^='sub-entry-']").forEach((el) => {
      const n = el.id.slice("sub-entry-".length);
      const pos = Number(el.getAttribute("aria-posinset")) || 0;
      setSize = Math.max(setSize, Number(el.getAttribute("aria-setsize")) || 0);
      const li = root.querySelector("[id='listItem-" + n + "']");
      const head = root.querySelector("[id='itemHeader-" + n + "']");
      const lead = clean(head ? head.textContent : "") || clean(li ? li.textContent : "");
      rows.push({ pos: pos || Number(n) + 1, text: clean(el.textContent), sec: secondsOf(lead), speaker: speakerOf(clean(head ? head.textContent : "")) });
    });
    return { rows, setSize };
  }

  // Rows (in any order, possibly seen twice while scrolling) -> "[m:ss] text" lines.
  function toLines(rows) {
    const byPos = new Map();
    // A row can be seen again later with its header drawn (the time, the speaker): keep the fuller one.
    rows.forEach((r) => {
      if (!r.text) return;
      const had = byPos.get(r.pos);
      if (!had) { byPos.set(r.pos, Object.assign({}, r)); return; }
      if (had.sec < 0 && r.sec >= 0) had.sec = r.sec;
      if (!had.speaker && r.speaker) had.speaker = r.speaker;
    });
    const sorted = Array.from(byPos.values()).sort((a, b) => a.pos - b.pos).filter((r) => !isSystemLine(r.text));
    let who = "";
    sorted.forEach((r) => { if (r.speaker) who = r.speaker; r.who = who; });
    const names = new Set(sorted.map((r) => r.who).filter(Boolean));
    return sorted.map((r) => (r.sec >= 0 ? "[" + clock(r.sec) + "] " : "") + (names.size > 1 && r.who ? r.who + ": " : "") + r.text);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const labelOf = (el) => (el.getAttribute("aria-label") || el.textContent || "").trim();

  function findPanel(doc, o) {
    const want = String(o.panel_label || "").toLowerCase();
    const cands = Array.from(doc.querySelectorAll("[aria-label]")).filter((n) => (n.getAttribute("aria-label") || "").toLowerCase() === want);
    return cands.find((n) => n.querySelector("[id^='sub-entry-']")) || null;
  }
  function scrollBoxOf(panel, win) {
    let best = null;
    panel.querySelectorAll("*").forEach((n) => {
      const oy = win.getComputedStyle(n).overflowY;
      if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 50 && (!best || n.scrollHeight > best.scrollHeight)) best = n;
    });
    return best;
  }

  // doc/win are passed in so the reader can be tested without a browser.
  async function readTranscript(doc, win, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    let panel = findPanel(doc, o);
    if (!panel) {
      const open = Array.from(doc.querySelectorAll("button")).find((b) => labelOf(b).toLowerCase().includes(String(o.open_button).toLowerCase()));
      if (open) open.click();
      const until = Date.now() + o.panel_wait_ms;
      while (!panel && Date.now() < until) { await sleep(300); panel = findPanel(doc, o); }
    }
    if (!panel) return { ok: true, lines: [], note: "No transcript found on this recording (transcription was probably not turned on in the meeting)." };

    const seen = [];
    let setSize = 0;
    const grab = () => { const r = readRows(panel); r.rows.forEach((x) => seen.push(x)); setSize = Math.max(setSize, r.setSize); return new Set(seen.map((x) => x.pos)).size; };
    const box = scrollBoxOf(panel, win);
    if (box) { box.scrollTop = 0; await sleep(o.scroll_delay_ms); }
    let have = grab();
    let still = 0;
    for (let step = 0; box && step < o.max_steps && !(setSize && have >= setSize) && still < 3; step++) {
      const before = box.scrollTop;
      box.scrollTop = before + Math.max(200, Math.floor(box.clientHeight * 0.8));
      await sleep(o.scroll_delay_ms);
      const now = grab();
      still = box.scrollTop === before && now === have ? still + 1 : 0;
      have = now;
    }
    let lines = toLines(seen);
    let note = setSize && have < setSize ? "Only " + have + " of " + setSize + " transcript rows could be read." : "";
    const joined = lines.join("\n");
    if (joined.length > o.text_chars) {
      let cut = joined.slice(0, o.text_chars);
      cut = cut.slice(0, cut.lastIndexOf("\n") > 0 ? cut.lastIndexOf("\n") : cut.length);
      lines = cut.split("\n");
      note = (note ? note + " " : "") + "Transcript shortened to the first " + lines.length + " lines.";
    }
    return { ok: true, lines, rows: have, note };
  }

  const api = { secondsOf, clock, speakerOf, readRows, toLines, readTranscript };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.HTStream = api;

  if (typeof document === "undefined" || typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.onMessage || globalThis.__htuStreamLive) return;
  globalThis.__htuStreamLive = true;
  if (window.top !== window) return;

  // Passive until the extension asks; then one read of this page.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || msg.action !== "streamTranscript") return;
    readTranscript(document, window, msg.options)
      .then((r) => reply(Object.assign({ title: document.title }, r)), (e) => reply({ ok: false, error: (e && e.message) || String(e) }));
    return true;
  });
})();
