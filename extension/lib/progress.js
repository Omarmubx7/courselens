// "How long is left" for a capture or a transcript pass. Shared by the popup and
// the bar on the course page, so both always say the same thing.
// Also: where a captured course's progress is kept.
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

  // What to tell the student when a step has been quiet for a while: which step
  // it is, and what would help. "" while things move normally.
  const SLOW = {
    start: [60, "The video reader is taking a while to start. It is still trying."],
    captions: [90, "Waiting for the video site. This needs a good internet connection."],
    download: [90, "Downloading this lecture is slow. CourseLens downloads every video, so it needs a good internet connection."],
    upload: [90, "Passing this video to the video reader is taking a while. It is still working."],
    transcribe: [240, "Turning speech into text on your computer. This is the slow part; it is still working."],
    ocr: [240, "Reading words in pictures on your computer is slow. It is still working."],
    waiting: [30, "Waiting for another course to finish on this computer."],
  };
  function slowNote(course, now) {
    const tr = (course && course.tr) || {};
    const rule = SLOW[tr.stage];
    return rule && tr.since && (now || Date.now()) - tr.since > rule[0] * 1000 ? rule[1] : "";
  }

  // "Got 40 of 96 videos", for the work still running or left undone.
  function gotText(course) {
    const tr = (course && course.tr) || {};
    const part = (line, word) => (line && line.total ? (line.got || 0) + " of " + line.total + " " + word : "");
    const text = [part(tr.video, "videos"), part(tr.pictures, "pictures")].filter(Boolean).join(" and ");
    return text ? "Got " + text : "";
  }

  // How many videos and pictures still have no words after a pass.
  function missing(course) {
    const tr = (course && course.tr) || {};
    const left = (line) => (line && line.total ? Math.max(0, line.total - (line.got == null ? line.done : line.got)) : 0);
    return { videos: left(tr.video), pictures: left(tr.pictures) };
  }

  // These change many times during a capture. They are kept in their own small
  // record, so a progress step does not rewrite every page of the course. Courses
  // saved by older versions still have them inside crawl:<id>; both shapes read.
  const FIELDS = ["done", "total", "current", "tr", "bundle", "transcriptCount"];
  const keyFor = (courseId) => "crawlprog:" + courseId;

  function split(course) {
    const main = Object.assign({}, course);
    const progress = { updatedAt: course.updatedAt };
    FIELDS.forEach((f) => {
      if (f in main) progress[f] = main[f];
      delete main[f];
    });
    return { main, progress };
  }

  // The course as one object, with whichever "updatedAt" is newer.
  function merge(main, progress) {
    if (!main) return null;
    const out = Object.assign({}, main, progress);
    if (progress && String(main.updatedAt || "") > String(progress.updatedAt || "")) out.updatedAt = main.updatedAt;
    return out;
  }

  // For chrome.storage.onChanged: the course after these changes, null when it
  // was removed, undefined when they are not about it.
  function changed(current, changes, courseId) {
    const main = changes["crawl:" + courseId];
    const progress = changes[keyFor(courseId)];
    if (main && !main.newValue) return null;
    if (!main && (!progress || !current)) return undefined;
    // An unchanged record is left out of the event: keep what we hold of it.
    const held = current && !progress ? split(current).progress : null;
    const base = main ? Object.assign({}, held, main.newValue) : current;
    return merge(base, progress && progress.newValue);
  }

  const api = { secondsLeft, label, bars, slowNote, gotText, missing, FIELDS, keyFor, split, merge, changed };
  globalThis.HTProgress = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
