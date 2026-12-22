// Store copies are updated by the browser itself. A copy installed by hand
// cannot be, so it has to be told when a newer release is out. Shared by the
// popup and the background.
(function () {
  const LATEST_API = "https://api.github.com/repos/Omarmubx7/courselens/releases/latest";
  const RELEASES = "https://github.com/Omarmubx7/courselens/releases/latest";

  const newer = (a, b) => {
    const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };
  async function installedByHand() {
    const manifest = chrome.runtime.getManifest ? chrome.runtime.getManifest() : null;
    if (!manifest || manifest.update_url) return false; // the Chrome, Edge and Opera stores add it
    if (!manifest.browser_specific_settings) return true; // a Chrome-family copy loaded by hand
    // Firefox: only a temporary copy is certainly not from the add-on store.
    try { return (await chrome.management.getSelf()).installType === "development"; } catch (e) { return false; }
  }
  // The newer version's number, or "". Asks GitHub at most once a day and sends
  // nothing about the student.
  async function newerRelease() {
    const have = (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || "";
    if (!/^\d/.test(have) || !(await installedByHand())) return "";
    let saved = (await chrome.storage.local.get("latest:version"))["latest:version"];
    if (!saved || Date.now() - saved.at > 24 * 3600 * 1000) {
      const res = await fetch(LATEST_API, { credentials: "omit" });
      const tag = res.ok ? String((await res.json()).tag_name || "").replace(/^v/, "") : "";
      saved = { version: /^\d+\.\d+\.\d+$/.test(tag) ? tag : "", at: Date.now() };
      await chrome.storage.local.set({ "latest:version": saved });
    }
    return saved.version && newer(saved.version, have) ? saved.version : "";
  }

  // A store copy: ask the store now instead of waiting hours for the browser's
  // own round. Chrome-family only (Firefox has no such call); the browser limits
  // how often it really asks, and installs when the extension is idle.
  // When the store already has a newer version, its number is kept so the popup
  // can offer to restart into it now.
  async function askStore() {
    const manifest = chrome.runtime.getManifest ? chrome.runtime.getManifest() : null;
    if (!manifest || !manifest.update_url || !chrome.runtime.requestUpdateCheck) return;
    try {
      const r = await chrome.runtime.requestUpdateCheck();
      if (r && r.status === "update_available" && r.version) await chrome.storage.local.set({ updateReady: r.version });
    } catch (e) { /* the browser's own check still runs */ }
  }

  const api = { RELEASES, newer, newerRelease, askStore };
  globalThis.HTUpdates = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
