// The small progress card at the bottom right of a page: percent, bar and a line
// of detail. Shared by the course crawl and the Teams capture so both look and
// behave the same.
(function () {
  let box = null;

  function show(percent, title, detail) {
    if (typeof document === "undefined" || !document.body) return;
    if (!box || !box.isConnected) {
      box = document.createElement("div");
      box.id = "htu-bridge-progress";
      box.setAttribute("role", "status");
      box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;width:280px;padding:14px 16px;border-radius:14px;background:#fff;color:#240f11;box-shadow:0 12px 32px rgba(36,15,17,.22);font:13px/1.45 system-ui,sans-serif;direction:ltr;text-align:left";
      box.innerHTML = '<div style="display:flex;justify-content:space-between;gap:8px"><b></b><b></b></div>' +
        '<div style="height:8px;margin:8px 0 6px;border-radius:5px;background:#e2e8f0;overflow:hidden"><i style="display:block;height:100%;width:0;background:linear-gradient(90deg,#d22334,#b92e52);transition:width .6s ease"></i></div>' +
        "<span></span>";
      document.body.appendChild(box);
    }
    const heads = box.querySelectorAll("b");
    heads[0].textContent = title;
    heads[1].textContent = percent + "%";
    box.querySelector("i").style.width = percent + "%";
    box.querySelector("span").textContent = detail;
  }

  // Show the last state, then let the card fade out after a few seconds.
  function end(percent, title, detail) {
    if (!box) return;
    show(percent, title, detail);
    const old = box;
    box = null;
    setTimeout(() => old.remove(), 8000);
  }

  const api = { show, end };
  globalThis.HTPageBar = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
