// "Copy this page" on any website. Added to the tab only when the student presses
// the button (activeTab), and reads nothing but what the page already shows.
(function () {
  const DROP = "nav, header, footer, aside, [hidden], [aria-hidden=true], input, textarea, select, script, style, noscript";
  const MAX = 400000;
  const words = (el) => (el ? (el.textContent || "").replace(/\s+/g, " ").trim().length : 0);

  function read() {
    const picked = String(globalThis.getSelection ? globalThis.getSelection() : "").trim();
    let markdown = picked;
    if (!markdown) {
      const area = Array.from(document.querySelectorAll("article, main, [role=main]")).sort((a, b) => words(b) - words(a))[0];
      const root = (words(area) >= 200 ? area : document.body).cloneNode(true);
      root.querySelectorAll(DROP).forEach((el) => el.remove());
      markdown = globalThis.htmlToMd(root, { baseUrl: location.href });
    }
    return { title: document.title || location.hostname, url: location.href, markdown: markdown.slice(0, MAX) };
  }

  globalThis.HTPage = { read };
})();
