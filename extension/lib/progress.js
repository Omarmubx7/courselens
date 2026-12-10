// "How long is left" for a capture or a transcript pass. Shared by the popup and
// the bar on the course page, so both always say the same thing.
(function () {
  // Pages are read one at a time, at least 1.5 s apart.
  const MIN_PER_PAGE = 1500;

  function secondsLeft(startedAt, done, total, now) {
    const left = Math.max(0, (total || 0) - (done || 0));
    if (!total || !left) return 0;
    const started = typeof startedAt === "number" ? startedAt : Date.parse(startedAt || "") || 0;
    const elapsed = started ? Math.max(0, (now || Date.now()) - started) : 0;
    const perPage = done > 1 && elapsed ? Math.max(MIN_PER_PAGE, elapsed / done) : 3000;
    return Math.ceil((perPage * left) / 1000);
  }

  function label(seconds) {
    if (!seconds) return "almost done";
    if (seconds < 60) return "about " + Math.max(5, Math.ceil(seconds / 5) * 5) + " sec left";
    const min = Math.round(seconds / 60);
    if (min < 60) return "about " + min + " min left";
    return "about " + Math.floor(min / 60) + " h " + (min % 60) + " min left";
  }

  const api = { secondsLeft, label };
  globalThis.HTProgress = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
