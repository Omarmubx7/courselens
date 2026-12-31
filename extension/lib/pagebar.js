// The small progress card at the bottom right of a page: percent, bar and a line
// of detail. Shared by the course crawl and the Teams capture so both look and
// behave the same.
(function () {
  let box = null;

  const CARD = "width:280px;padding:14px 16px;border-radius:14px;background:rgba(236,234,240,.78);color:#1a2233;-webkit-backdrop-filter:blur(16px) saturate(150%);backdrop-filter:blur(16px) saturate(150%);border:1px solid rgba(255,255,255,.75);box-shadow:0 12px 32px rgba(18,18,22,.18)";
  const HTML = '<div style="display:flex;justify-content:space-between;gap:8px"><b></b><b></b>' +
    '<button type="button" class="x" aria-label="Close" style="display:none;border:0;background:none;color:inherit;font:700 14px/1 system-ui,sans-serif;cursor:pointer;padding:2px">\u2715</button></div>' +
    '<div style="height:8px;margin:8px 0 6px;border-radius:5px;background:rgba(70,60,90,.18);overflow:hidden"><i style="display:block;height:100%;width:0;transition:width .6s ease"></i></div>' +
    '<span style="display:block;overflow-wrap:anywhere"></span>' +
    '<button type="button" class="go" style="display:none;width:100%;margin-top:10px;padding:13px;border:0;border-radius:10px;color:#fff;font:700 16px/1.2 system-ui,sans-serif;cursor:pointer"></button>';

  // The card takes its system's colour: eLearning red, portal blue, Teams purple.
  function systemColour() {
    const host = (typeof location !== "undefined" && location.hostname) || "";
    if (/(^|\.)(teams\.microsoft\.com|teams\.cloud\.microsoft|sharepoint\.com)$/.test(host)) return "#47399c";
    return /^(sis|portal)\./.test(host) ? "#14507f" : "#ab1d30";
  }

  function card(data) {
    const el = document.createElement("div");
    el.style.cssText = CARD;
    el.innerHTML = HTML;
    el.querySelector("i").style.background = systemColour();
    if (data) fill(el, data.pct, data.label, data.text);
    return el;
  }
  function fill(el, percent, title, detail) {
    const heads = el.querySelectorAll("b");
    heads[0].textContent = title;
    heads[1].textContent = percent + "%";
    el.querySelector("i").style.width = percent + "%";
    el.querySelector("span").textContent = detail;
  }

  // `above` are more bars, each its own card over the first: [{ label, pct, text }].
  function show(percent, title, detail, above) {
    if (typeof document === "undefined" || !document.body) return;
    if (!box || !box.isConnected) {
      box = document.createElement("div");
      box.id = "courselens-progress";
      box.setAttribute("role", "status");
      box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;display:flex;flex-direction:column;gap:8px;font:13px/1.45 system-ui,sans-serif;direction:ltr;text-align:left";
      box.append(document.createElement("div"), card());
      box.firstChild.style.cssText = "display:flex;flex-direction:column;gap:8px";
      document.body.appendChild(box);
    }
    box.firstChild.replaceChildren(...(above || []).map(card));
    box.firstChild.style.display = above && above.length ? "flex" : "none";
    fill(box.lastChild, percent, title, detail);
    idle(false);
  }

  // A card that waits for the student: no percent or bar, and it can be closed.
  let waitingCard = false;
  function idle(on) {
    const main = box.lastChild;
    waitingCard = on;
    main.querySelectorAll("b")[1].style.display = on ? "none" : "";
    main.querySelector("i").parentNode.style.display = on ? "none" : "";
    main.querySelector(".x").style.display = on ? "" : "none";
    main.querySelector(".x").onclick = on ? remove : null;
  }
  function remove() {
    if (box) box.remove();
    box = null;
    waitingCard = false;
  }

  // The big button on the card (Start, Stop, Continue); no label hides it.
  // show() keeps it, so a progress tick never swaps it out under the pointer.
  function button(label, onClick) {
    if (!box) return;
    const b = box.lastChild.querySelector(".go");
    b.textContent = label || "";
    b.onclick = onClick || null;
    b.style.display = label ? "block" : "none";
    b.style.background = systemColour();
  }

  // Nothing is read until the student presses the button.
  function offer(title, detail, label, onClick) {
    show(0, title, detail);
    if (!box) return;
    idle(true);
    button(label, onClick);
  }
  // Takes away an offer that no longer fits the page; a running card stays.
  function dismiss() { if (waitingCard) remove(); }

  // Show the last state, then let the card fade out after a few seconds.
  function end(percent, title, detail, rows) {
    if (!box) return;
    show(percent, title, detail, rows);
    button();
    const old = box;
    box = null;
    setTimeout(() => old.remove(), 8000);
  }

  const api = { show, end, button, offer, dismiss };
  globalThis.HTPageBar = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
