// Debug log for reproducing a bug. Off unless the student turns it on; it stays in
// chrome.storage.local until they save the file themselves. Never records page
// text, titles, cookies, tokens or the sesskey: see clean().
(function () {
  const ON_KEY = "debug:on";
  // The log is kept in small blocks so a write never copies the whole of it.
  const IDX_KEY = "debug:idx";
  const blockKey = (n) => "debug:log:" + n;
  const BLOCK = 100; // events per block
  const BLOCKS = 30; // 3000 events kept
  const api = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local ? chrome : null;

  let on = null; // null until storage answered
  let early = []; // events from before that answer
  let isHost = false; // true in the background, which owns the stored log
  let pending = [];
  let timer = null;
  let chain = Promise.resolve();
  let where = "page";

  // A web address keeps its host, path and numeric id; nothing else.
  function cleanUrl(u) {
    try {
      const url = new URL(u);
      if (/google/i.test(url.hostname)) return url.protocol + "//" + url.hostname + "/…";
      let path = url.pathname.replace(/(\/pluginfile\.php\/).*?(\.[a-z0-9]{1,5})?$/i, "$1…$2");
      path = path.replace(/[A-Za-z0-9_-]{24,}/g, "…");
      const id = url.searchParams.get("id");
      return url.protocol + "//" + url.host + path + (id && /^\d+$/.test(id) ? "?id=" + id : "");
    } catch (e) { return "(url)"; }
  }

  function cleanText(s) {
    return String(s)
      .replace(/\b(?:https?|moz-extension|chrome-extension):\/\/[^\s"'<>)\]]+/g, cleanUrl)
      .replace(/(sesskey|token|key|sig|signature|auth|cookie|password|MoodleSession)\s*["']?\s*[=:]\s*["']?[^\s"'&,;]+/gi, "$1=…")
      .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "(email)")
      .replace(/\b\d{7,}\b/g, "(number)")
      .slice(0, 300);
  }

  function clean(data, depth) {
    if (data == null || typeof data === "number" || typeof data === "boolean") return data;
    if (typeof data === "string") return cleanText(data);
    if (data instanceof Error || (data && typeof data.message === "string" && data.stack)) {
      return { error: cleanText(data.message), at: cleanText(String(data.stack || "").split("\n").slice(0, 4).join(" | ")) };
    }
    if ((depth || 0) > 2) return "…";
    if (Array.isArray(data)) return data.slice(0, 20).map((x) => clean(x, (depth || 0) + 1));
    const out = {};
    Object.keys(data).slice(0, 30).forEach((k) => {
      out[k] = /title|name|markdown|text|profile|data|bytes|courses/i.test(k) && k !== "textChars" ? "(left out)" : clean(data[k], (depth || 0) + 1);
    });
    return out;
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending.length || !api) return chain;
    const batch = pending;
    pending = [];
    chain = chain.then(async () => {
      let n = (await api.storage.local.get(IDX_KEY))[IDX_KEY] || 0;
      let block = (await api.storage.local.get(blockKey(n)))[blockKey(n)] || [];
      if (block.length >= BLOCK) {
        n += 1;
        block = [];
        if (n >= BLOCKS) await api.storage.local.remove(blockKey(n - BLOCKS));
      }
      await api.storage.local.set({ [IDX_KEY]: n, [blockKey(n)]: block.concat(batch) });
    }).catch(() => {});
    return chain;
  }

  // Background only: queue one entry for the stored log.
  function add(entry, urgent) {
    if (!on || !entry) return;
    pending.push(entry);
    if (urgent) return flush();
    if (!timer) timer = setTimeout(flush, 1000);
  }

  function emit(entry, urgent) {
    if (isHost) return add(entry, urgent);
    try {
      const sent = api.runtime.sendMessage({ action: "debugLog", entry, urgent: !!urgent });
      if (sent && sent.catch) sent.catch(() => {});
    } catch (e) { /* extension reloaded under this page */ }
  }

  function log(event, data) {
    if (!api || on === false) return;
    const entry = { t: new Date().toISOString(), in: where, ev: event };
    if (data !== undefined) entry.d = clean(data);
    if (on === null) { if (early.length < 50) early.push(entry); return; }
    emit(entry, /error|fail/i.test(event));
  }

  function setOn(value) {
    on = !!value;
    if (on) early.forEach((e) => emit(e));
    early = [];
    if (!on) { pending = []; clearTimeout(timer); timer = null; }
  }

  // name: which part of the extension this is. host: true in the background.
  function start(name, host) {
    where = name;
    isHost = !!host;
  }

  async function blockKeys() {
    const n = (await api.storage.local.get(IDX_KEY))[IDX_KEY] || 0;
    return Array.from({ length: Math.min(n + 1, BLOCKS) }, (_, i) => blockKey(n - i)).reverse();
  }

  async function entries() {
    const keys = await blockKeys();
    const got = await api.storage.local.get(keys);
    return keys.reduce((all, k) => all.concat(got[k] || []), []);
  }

  async function save(env) {
    await flush();
    return ["CourseLens debug log", JSON.stringify(clean(env || {}))]
      .concat((await entries()).map((e) => JSON.stringify(e))).join("\n") + "\n";
  }

  async function clear() {
    pending = [];
    await chain;
    await api.storage.local.remove((await blockKeys()).concat(IDX_KEY));
  }

  if (api) {
    Promise.resolve(api.storage.local.get(ON_KEY)).then((d) => setOn(d && d[ON_KEY]), () => setOn(false));
    if (api.storage.onChanged) {
      api.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[ON_KEY]) setOn(changes[ON_KEY].newValue);
      });
    }
  }

  // Errors nothing else catches. In a course tab, only the extension's own.
  if (typeof addEventListener === "function" && api && api.runtime) {
    let own = "";
    try { own = api.runtime.getURL(""); } catch (e) { own = ""; }
    const mine = (s) => !!own && String(s || "").indexOf(own) !== -1;
    addEventListener("error", (e) => {
      if (mine(e.filename)) log("uncaught error", { message: e.message, file: e.filename, line: e.lineno });
    });
    addEventListener("unhandledrejection", (e) => {
      const r = e.reason || {};
      if (mine(r.stack) || mine(r.fileName)) log("unhandled rejection error", r);
    });
  }

  globalThis.HTDebug = { log, add, start, flush, save, entries, clear, clean, ON_KEY };
  if (typeof module !== "undefined" && module.exports) module.exports = globalThis.HTDebug;
})();
