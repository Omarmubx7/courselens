// Minimal DOM -> Markdown converter.
// Global: htmlToMd(root, { baseUrl }). Also exported for Node tests.
(function () {
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "SVG", "IFRAME", "NAV", "BUTTON", "INPUT", "SELECT", "TEXTAREA"]);
  let base = "";
  function abs(url) {
    if (!url) return "";
    try { return new URL(url, base || undefined).href; } catch (e) { return url; }
  }
  function inlineText(node) { return Array.from(node.childNodes).map(walk).join("").replace(/\s+/g, " ").trim(); }
  // Keep the spaces around bold/italic text so words do not run together.
  function marked(text, mark) {
    const t = text.trim();
    if (!t) return text ? " " : "";
    return (/^\s/.test(text) ? " " : "") + mark + t + mark + (/\s$/.test(text) ? " " : "");
  }
  function walk(node) {
    if (node.nodeType === 3) return node.nodeValue.replace(/\s+/g, " ");
    if (node.nodeType !== 1 || SKIP.has(node.tagName.toUpperCase())) return "";
    const tag = node.tagName.toLowerCase();
    const kids = () => Array.from(node.childNodes).map(walk).join("");
    if (/^h[1-6]$/.test(tag)) return "\n\n" + "#".repeat(+tag[1]) + " " + inlineText(node) + "\n\n";
    switch (tag) {
      case "p": return "\n\n" + kids().trim() + "\n\n";
      case "br": return "\n";
      case "hr": return "\n\n---\n\n";
      case "strong": case "b": return marked(kids(), "**");
      case "em": case "i": return marked(kids(), "*");
      case "code": return node.parentElement && node.parentElement.tagName === "PRE" ? kids() : "`" + kids() + "`";
      case "pre": return "\n\n```\n" + node.textContent.replace(/\n+$/, "") + "\n```\n\n";
      case "a": {
        const t = inlineText(node); const h = node.getAttribute("href");
        if (!t) return "";
        if (!h || h.startsWith("#") || h.startsWith("javascript:")) return t;
        return "[" + t + "](" + abs(h) + ")";
      }
      case "img": {
        const a = node.getAttribute("alt") || ""; const s = node.getAttribute("src");
        return s ? "![" + a + "](" + abs(s) + ")" : "";
      }
      case "ul": case "ol": {
        const ord = tag === "ol"; let i = 0;
        const items = Array.from(node.children).filter((c) => c.tagName === "LI").map((li) => {
          i++; const body = walk(li).trim().replace(/\n{2,}/g, "\n").replace(/\n/g, "\n  ");
          return (ord ? i + ". " : "- ") + body;
        });
        return "\n\n" + items.join("\n") + "\n\n";
      }
      case "li": return kids();
      case "blockquote": return "\n\n" + kids().trim().split("\n").map((l) => "> " + l).join("\n") + "\n\n";
      case "table": {
        const rows = Array.from(node.querySelectorAll("tr")).map((tr) => Array.from(tr.children).map((c) => inlineText(c).replace(/\|/g, "\\|")));
        if (!rows.length) return "";
        const w = Math.max.apply(null, rows.map((r) => r.length));
        const pad = (r) => { while (r.length < w) r.push(""); return "| " + r.join(" | ") + " |"; };
        const out = [pad(rows[0]), "| " + Array(w).fill("---").join(" | ") + " |"].concat(rows.slice(1).map(pad));
        return "\n\n" + out.join("\n") + "\n\n";
      }
      case "div": case "section": case "article": case "main": return "\n" + kids() + "\n";
      default: return kids();
    }
  }
  function htmlToMd(root, opts) {
    const prev = base;
    base = (opts && opts.baseUrl) || (globalThis.location && globalThis.location.href) || "";
    try {
      return walk(root).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    } finally {
      base = prev;
    }
  }
  globalThis.htmlToMd = htmlToMd;
  if (typeof module !== "undefined" && module.exports) module.exports = { htmlToMd };
})();
