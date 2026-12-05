// Content script: extracts the current page as Markdown + video links. Config-driven (config.json).
let CFG = null;
async function loadConfig() {
  if (CFG) return CFG;
  try { CFG = await (await fetch(chrome.runtime.getURL("config.json"))).json(); } catch (e) { CFG = { pages: {}, strip: [] }; }
  return CFG;
}
function detectType(cfg, url) {
  for (const [type, p] of Object.entries(cfg.pages || {})) {
    if ((p.url_patterns || []).some((re) => new RegExp(re).test(url))) return type;
  }
  return "other";
}
function pickContent(cfg, type) {
  const sels = ((cfg.pages || {})[type] || {}).content || ["#region-main", "main", "[role=main]"];
  for (const s of sels) { const el = document.querySelector(s); if (el) return el; }
  return document.body;
}
function findVideos(cfg, root) {
  const re = new RegExp(cfg.video_pattern || "youtube|youtu\\.be|vimeo|\\.mp4|\\.m3u8|\\.webm|kaltura|panopto|zoom|hvp|h5p|stream|video", "i");
  const seen = new Set(), out = [];
  root.querySelectorAll("iframe, source, video, a").forEach((t) => {
    const src = t.getAttribute("src") || t.getAttribute("href") || "";
    if (!src || !re.test(src)) return;
    let url; try { url = new URL(src, location.href).href; } catch (e) { return; }
    if (seen.has(url)) return; seen.add(url);
    out.push({ tag: t.tagName.toLowerCase(), url });
  });
  return out;
}
async function extract() {
  const cfg = await loadConfig();
  const type = detectType(cfg, location.href);
  const root = pickContent(cfg, type);
  const videos = findVideos(cfg, root); // collect before stripping/converting (iframes are skipped in Markdown)
  const clone = root.cloneNode(true);
  (cfg.strip || []).forEach((s) => clone.querySelectorAll(s).forEach((n) => n.remove()));
  return {
    title: document.title.trim(),
    type,
    source_url: location.href,
    captured_at: new Date().toISOString(),
    markdown: globalThis.htmlToMd(clone),
    videos,
  };
}
chrome.runtime.onMessage.addListener((msg, _s, send) => {
  if (msg && msg.action === "extract") { extract().then(send).catch((e) => send({ error: String(e) })); return true; }
});
