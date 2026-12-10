const f = ["major", "courses", "language", "ai"];
// AI chat choices come from the shared list so popup, guide and profile agree.
(function fillAi() {
  const sel = document.getElementById("ai");
  if (!sel || typeof HTAiSites === "undefined") return;
  HTAiSites.SITES.concat([{ id: "other", name: "Other / I'll open it myself" }]).forEach((s) => {
    const o = document.createElement("option");
    o.value = s.id;
    o.textContent = s.name;
    sel.appendChild(o);
  });
})();
const status = (t) => { const el = document.getElementById("status"); if (el) el.textContent = t; };

function render(profile) {
  f.forEach((k) => { if (profile[k]) document.getElementById(k).value = profile[k]; });
  // Courses the extension picked up from the pages the student opened.
  const names = profile.courseNames || {};
  const rows = Object.keys(names).map((code) => names[code] + " (" + code + ")");
  document.getElementById("auto").textContent = rows.length ? "Auto-added: " + rows.join(", ") : "";
}

async function refreshMcp() {
  try {
    const res = await chrome.runtime.sendMessage({ action: "mcpPairingCheck" });
    status(res && res.approved ? "MCP bridge: enabled (read-only, local)." : "MCP bridge: disabled.");
  } catch (e) {
    status("MCP bridge: unknown state.");
  }
}

chrome.storage.sync.get("profile", ({ profile = {} }) => render(profile));
refreshMcp();

document.getElementById("save").onclick = () => {
  // Merge: never drop courseNames (or future fields) that auto-fill added.
  chrome.storage.sync.get("profile", ({ profile = {} }) => {
    f.forEach((k) => (profile[k] = document.getElementById(k).value));
    chrome.storage.sync.set({ profile }, () => (document.getElementById("ok").textContent = "Saved"));
  });
};

document.getElementById("mcpEnable").onclick = async () => {
  status("Enabling MCP bridge...");
  try {
    const res = await chrome.runtime.sendMessage({ action: "mcpApprove" });
    if (res && res.error) throw new Error(res.error);
    const warning = res && res.warning ? ("\n" + res.warning) : "";
    status("MCP bridge enabled (read-only, local)." + warning);
  } catch (e) {
    const ex = globalThis.HTErrors ? HTErrors.explain(e) : { title: (e && e.message) || String(e), fix: "" };
    status("Could not enable MCP bridge: " + ex.title + (ex.fix ? "\n" + ex.fix : ""));
  }
};

document.getElementById("mcpDisable").onclick = async () => {
  try {
    await chrome.runtime.sendMessage({ action: "mcpRevoke" });
    status("MCP bridge disabled.");
  } catch (e) {
    status("Could not disable MCP bridge: " + ((e && e.message) || e));
  }
};
