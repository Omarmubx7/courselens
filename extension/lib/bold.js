// Students skim: the few words that matter are bold wherever a sentence appears.
// Watches the page, so every message gets it without its caller doing anything.
(function () {
  const KEY = new RegExp([
    "\\d+ (?:of \\d+ )?(?:missing )?(?:pages?|videos?|pictures?|weeks?|deadlines?|transcripts?)",
    "the whole course", "Not in it yet", "Ctrl\\+V", "⌘\\+V",
    "Copy what's ready", "Save as a file", "Read course again", "Keep the browser open",
    "(?:about )?1 GB(?: or more)?", "Wi-Fi", "good internet", "Setup complete", "too long",
    "1 جيجا(?: أو أكثر)?", "الواي فاي",
  ].join("|"), "g");
  // Already standing out, or not a sentence to read.
  const SKIP = "b,strong,h1,h2,h3,button,a,summary,textarea,pre,code,script,style";

  function mark(node) {
    const text = node.nodeValue;
    const found = Array.from(text.matchAll(KEY));
    if (!found.length || !node.parentElement || node.parentElement.closest(SKIP)) return;
    const parts = [];
    let at = 0;
    for (const m of found) {
      const b = node.ownerDocument.createElement("b");
      b.textContent = m[0];
      parts.push(text.slice(at, m.index), b);
      at = m.index + m[0].length;
    }
    parts.push(text.slice(at));
    node.replaceWith(...parts.filter(Boolean));
  }

  function bold(root) {
    const walker = root.ownerDocument.createTreeWalker(root, 4); // text nodes
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    texts.forEach(mark);
  }

  function watch(root) {
    bold(root);
    new root.ownerDocument.defaultView.MutationObserver(() => bold(root))
      .observe(root, { childList: true, characterData: true, subtree: true });
  }

  if (typeof document !== "undefined" && document.body) watch(document.body);
  if (typeof module !== "undefined" && module.exports) module.exports = { bold, watch };
})();
