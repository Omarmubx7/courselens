// When a capture should start by itself on a page the student opened.
// Shared by the Moodle course crawl and the Teams team capture.
// Never auto-resume a capture the student cancelled, and do not capture again
// one that was captured recently, unless CourseLens was updated since (an
// update may read things the old version could not, e.g. Firefox PDFs).
(function () {
  const STALE_MS = 3 * 60 * 1000;

  // A "running" capture with no news for STALE_MS was interrupted (tab closed).
  function isStale(status, now) {
    const last = Date.parse((status && status.updatedAt) || "") || 0;
    return !!status && status.status === "running" && !!last && now - last > STALE_MS;
  }

  // enabled: the feature switch in config; skipHours: how long a finished capture stays fresh.
  function shouldAutoStart(status, enabled, skipHours, now, version) {
    if (!enabled) return false;
    if (!status) return true;
    if (isStale(status, now)) return true;
    // A failed capture (network blip, signed out) is tried again the next time
    // the student opens the page; a minute apart, so it never loops.
    if (status.status === "error") return now - (Date.parse(status.updatedAt || "") || 0) > 60 * 1000;
    if (status.status !== "done") return false;
    if (version && status.extVersion !== version) return true;
    const hours = Number(skipHours || 0);
    if (!(hours > 0)) return true;
    const last = Date.parse(status.updatedAt || "") || 0;
    return !last || now - last > hours * 3600 * 1000;
  }

  const api = { isStale, shouldAutoStart, STALE_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.HTAutoRule = api;
})();
