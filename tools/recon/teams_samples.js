// Turns saved Microsoft Teams pages ("Save page as… complete") into small,
// scrubbed test samples. Keeps only the parts the Teams reader uses (title,
// channel header, post list, the Shared file grid) and replaces every person's
// name with "Person N". Run:
//   node tools/recon/teams_samples.js "<channel page>.html" [out-prefix]
// The Shared tab's file grid is read from "<channel page>_files/filebrowser.html".
// Extra names to scrub: private/scrub_names.txt (git-ignored) or HTU_SCRUB_NAMES="A;B".
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const ROOT = path.resolve(__dirname, "..", "..");
const KEEP = new Set(["id", "data-tid", "data-mid", "role", "aria-label", "aria-labelledby", "aria-selected",
  "data-automationid", "datetime", "title", "href", "filepreviewtype", "filedomain"]);
const BOTS = new Set(["Assignments"]);

function extraNames() {
  const out = (process.env.HTU_SCRUB_NAMES || "").split(";");
  const f = path.join(ROOT, "private", "scrub_names.txt");
  if (fs.existsSync(f)) out.push(...fs.readFileSync(f, "utf8").split(/\r?\n/));
  return out.map((s) => s.trim()).filter(Boolean);
}

// Strip everything the reader does not need: pictures, scripts, styles,
// generated class names, user ids, avatar URLs.
function clean(el) {
  // Saved pages hold a live sign-in token inside hidden forms (video players): forms and inputs go first.
  el.querySelectorAll("form,input,iframe,script,style,noscript,img,svg,link,meta,i[data-tabster-dummy],[data-tid=presence-badge]").forEach((n) => n.remove());
  [el, ...el.querySelectorAll("*")].forEach((n) => {
    [...n.attributes].forEach((a) => { if (!KEEP.has(a.name)) n.removeAttribute(a.name); });
    if (n.hasAttribute("href") && !/^#/.test(n.getAttribute("href"))) n.setAttribute("href", "#");
  });
  return el;
}

function namesIn(doc) {
  const names = new Set();
  doc.querySelectorAll("[id^=author-]").forEach((e) => names.add(e.textContent.trim()));
  doc.querySelectorAll("[data-automationid=field-Editor]").forEach((e) => names.add(e.textContent.trim()));
  doc.querySelectorAll("[aria-label^='Profile picture of']").forEach((e) => names.add(e.getAttribute("aria-label").replace(/^Profile picture of\s*/, "").replace(/\.$/, "").trim()));
  return [...names].filter((n) => n && !BOTS.has(n) && !/^Modified By$/i.test(n));
}

const R_JWT = /eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/g;
const R_URL = /https?:\/\/[^\s"'<>]+/g;
const R_ACCOUNT = /[a-z]+_[a-z]+_htu_edu_jo/gi;

function scrub(html, names) {
  const map = new Map();
  names.sort((a, b) => b.length - a.length).forEach((n) => { if (!map.has(n)) map.set(n, "Person " + (map.size + 1)); });
  for (const [n, fake] of map) {
    const re = new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    html = html.replace(re, fake);
  }
  return html
    .replace(R_JWT, "")
    .replace(R_URL, "https://example.invalid/shared-link")
    .replace(R_ACCOUNT, "person_one_htu_edu_jo")
    .replace(/19:[A-Za-z0-9_-]+@thread\.tacv2/g, "19:team@thread.tacv2")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "00000000-0000-0000-0000-000000000000")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "student@example.edu");
}

function page(title, body) {
  return "<!DOCTYPE html>\n<html><head><meta charset=\"utf-8\"><title>" + title + "</title></head><body>\n" + body + "\n</body></html>\n";
}

function channelSample(doc) {
  const parts = [];
  const header = doc.querySelector("[data-tid=entity-header]");
  if (header) parts.push(clean(header.cloneNode(true)).outerHTML);
  const pane = doc.querySelector("[data-tid=message-pane-body]") || doc.querySelector("[data-tid=message-pane-layout]");
  if (pane) parts.push(clean(pane.cloneNode(true)).outerHTML);
  return parts.join("\n");
}

function filesSample(doc) {
  const parts = [];
  const crumbs = doc.querySelector("[data-automationid=breadcrumb-container]");
  if (crumbs) parts.push(clean(crumbs.cloneNode(true)).outerHTML);
  const grid = doc.querySelector("[role=grid]");
  if (grid) parts.push(clean(grid.cloneNode(true)).outerHTML);
  return parts.join("\n");
}

function main() {
  const src = process.argv[2];
  const prefix = process.argv[3] || path.join(ROOT, "samples", "teams_");
  if (!src) { console.error("usage: node tools/recon/teams_samples.js <saved channel page.html> [out-prefix]"); process.exit(1); }
  const doc = new JSDOM(fs.readFileSync(src, "utf8")).window.document;
  const extra = extraNames();
  const written = [];

  const names = [...namesIn(doc), ...extra];
  const posts = channelSample(doc);
  if (doc.querySelector("[data-tid=channel-pane-message]")) {
    fs.writeFileSync(prefix + "channel.html", scrub(page(doc.title, posts), names));
    written.push(prefix + "channel.html");
  }

  const fb = path.join(src.replace(/\.html?$/i, "_files"), "filebrowser.html");
  if (fs.existsSync(fb)) {
    const fdoc = new JSDOM(fs.readFileSync(fb, "utf8")).window.document;
    const site = (/"webAbsoluteUrl":"([^"]+)"/.exec(fs.readFileSync(fb, "utf8")) || [])[1] || "";
    const fnames = [...namesIn(fdoc), ...names];
    // The live frame's address; the reader needs the site path, not the host's tenant name.
    const note = "<!-- frame: " + site.replace(/^https:\/\/[^/]+/, "https://tenant.sharepoint.com") + " -->";
    fs.writeFileSync(prefix + "files.html", scrub(page(fdoc.title, note + "\n" + filesSample(fdoc)), fnames));
    written.push(prefix + "files.html");
  }

  // Last check: no names, no tokens and no links survived.
  written.forEach((f) => {
    const raw = fs.readFileSync(f, "utf8");
    if (/eyJ[\w-]{10,}\.|access_token|<form|<input/i.test(raw)) { console.error("token or form left in " + f); process.exit(3); }
    const text = raw.toLowerCase();
    const leaked = names.filter((n) => text.includes(n.toLowerCase()));
    if (leaked.length) { console.error("name leaked into " + f); process.exit(2); }
    console.log("wrote " + path.relative(ROOT, f) + " (" + Math.round(text.length / 1024) + " KB)");
  });
}

main();
