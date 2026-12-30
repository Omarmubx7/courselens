// "Copy this page" on any website. Added to the tab only when the student presses
// the button (activeTab), and reads nothing but what the page already shows.
(function () {
  const DROP = "nav, header, footer, aside, [hidden], [aria-hidden=true], input, textarea, select, script, style, noscript";
  const MAX = 400000;
  const words = (el) => (el ? (el.textContent || "").replace(/\s+/g, " ").trim().length : 0);

  // Hidden by the site's own CSS: not something the student is looking at.
  function hidden(el) {
    const s = getComputedStyle(el);
    return s.display === "none" || s.visibility === "hidden";
  }
  function shown(el) {
    for (; el; el = el.parentElement) if (hidden(el)) return false;
    return true;
  }

  function read() {
    const picked = String(globalThis.getSelection ? globalThis.getSelection() : "").trim();
    let markdown = picked;
    if (!markdown) {
      const area = Array.from(document.querySelectorAll("article, main, [role=main]")).filter(shown).sort((a, b) => words(b) - words(a))[0];
      const base = words(area) >= 200 ? area : document.body;
      const root = base.cloneNode(true);
      // Styles exist only on the live page, so match the copy to it element by element.
      const copies = root.querySelectorAll("*");
      base.querySelectorAll("*").forEach((el, i) => { if (hidden(el)) copies[i].remove(); });
      root.querySelectorAll(DROP).forEach((el) => el.remove());
      markdown = globalThis.htmlToMd(root, { baseUrl: location.href });
    }
    return { title: document.title || location.hostname, url: location.href, markdown: markdown.slice(0, MAX) };
  }

  globalThis.HTPage = { read };
})();
