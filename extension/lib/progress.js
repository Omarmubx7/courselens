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

  // One line per kind of work, stacked: the popup and the card on the course
  // page show the same ones. `videos` is how many the pages read so far hold.
  function bars(crawl, videos) {
    const c = crawl || {};
    const tr = c.tr || {};
    const reading = c.status === "running";
    const read = !reading ? 100 : c.total ? Math.min(100, Math.round((c.done / c.total) * 100)) : 0;
    const out = [{ id: "read", label: "Pages and files", pct: read, text: !reading ? "done" : c.total ? c.done + " of " + c.total : "starting" }];
    const add = (id, name, line) => {
      if (!line || !line.total) return;
      const waiting = line.done < line.total ? (reading && !line.current ? "after reading" : "waiting") : "";
      out.push({ id, label: name, pct: line.pct, text: line.done + " of " + line.total + " · " + (line.current || waiting || "done") });
    };
    let video = tr.video;
    if (videos && (!video || videos > video.total)) {
      const done = (video && video.done) || 0;
      video = { total: videos, done, pct: Math.floor((done / videos) * 100), current: video && video.current };
    }
    add("video", "Videos", video);
    add("pictures", "Pictures and scans", tr.pictures);
    return out;
  }

  const api = { secondsLeft, label, bars };
  globalThis.HTProgress = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
