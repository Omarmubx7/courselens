// Semester planner: one Markdown file across every captured course — all
// deadlines in date order, each course's brief criteria and topics, and the SIS
// pages the student saved (timetable, study plan). Pure; the popup feeds it
// what is already in chrome.storage.local. Needs lib/bundle.js (HTBundle).
(function () {
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DAY = 86400000;
  const oneLine = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const cell = (s) => oneLine(s).replace(/\|/g, "\\|");

  // Moodle activity dates: "Due: Monday, 12 January 2027, 11:59 PM".
  function parseMoodleDate(text) {
    const s = oneLine(text);
    const m = /(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i.exec(s);
    if (!m) return null;
    const mon = MONTHS.findIndex((x) => x.startsWith(m[2].toLowerCase().slice(0, 3)));
    if (mon < 0) return null;
    let h = m[4] ? Number(m[4]) : 23, mi = m[5] ? Number(m[5]) : 59;
    if (m[6]) { const pm = /pm/i.test(m[6]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    const label = (/^([^:]{1,30}):/.exec(s) || [])[1] || "Date";
    return { date: new Date(Number(m[3]), mon, Number(m[1]), h, mi), label: oneLine(label), hasTime: !!m[4] };
  }

  // HTU briefs write dates day/month/year: "Submission Date 12/01/2027",
  // "Activity 1 (Submission: 3/12/2026)", "Formative Assessment dates From 08/11/2026 to 07/01/2027".
  function briefDates(md) {
    const out = [];
    const text = oneLine(md);
    const d = (dd, mm, yy) => new Date(Number(yy), Number(mm) - 1, Number(dd), 23, 59);
    const D = "(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})";
    let m;
    const act = new RegExp("\\b(Activity|Part|Task)\\s*(\\d+)\\s*\\(\\s*Submission\\s*:?\\s*" + D, "gi");
    while ((m = act.exec(text))) out.push({ label: m[1] + " " + m[2] + " submission", date: d(m[3], m[4], m[5]) });
    const lab = new RegExp("\\b(Submission Date|Hand In Date|Issue Date)\\s*:?\\s*" + D, "gi");
    while ((m = lab.exec(text))) out.push({ label: m[1].replace(/\b\w/g, (c) => c.toUpperCase()), date: d(m[2], m[3], m[4]) });
    const win = new RegExp("Formative Assessment dates?\\s*:?\\s*From\\s*" + D + "\\s*to\\s*" + D, "gi");
    while ((m = win.exec(text))) {
      out.push({ label: "Formative assessment window opens", date: d(m[1], m[2], m[3]) });
      out.push({ label: "Formative assessment window closes", date: d(m[4], m[5], m[6]) });
    }
    return out;
  }

  function collectDeadlines(crawls) {
    const items = [], unread = [], seen = new Set();
    (crawls || []).forEach((c) => {
      const course = oneLine(c.courseTitle || "Course " + c.courseId);
      (c.pages || []).forEach((p) => {
        const add = (it) => {
          const key = course + "|" + it.label + "|" + it.date.getTime();
          if (seen.has(key)) return;
          seen.add(key);
          items.push(Object.assign({ course, what: oneLine(p.title), url: p.source_url || "" }, it));
        };
        (p.deadlines || []).forEach((txt) => {
          const r = parseMoodleDate(txt);
          if (r) add({ label: r.label, date: r.date, hasTime: r.hasTime, source: "eLearning" });
          else unread.push({ course, what: oneLine(p.title), text: oneLine(txt) });
        });
        const fileTexts = [p.markdown].concat((p.files || []).map((f) => f.text)).filter((t) => /^(PDF|File) text \(/.test(t || ""));
        fileTexts.forEach((t) => briefDates(t.replace(/\|/g, " ")).forEach((r) => add(Object.assign(r, { source: "brief PDF" }))));
      });
    });
    return { items: items.sort((a, b) => a.date - b.date), unread };
  }

  const pad = (n) => (n < 10 ? "0" : "") + n;
  function fmtDate(d, withTime) {
    const s = WEEKDAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()].slice(0, 3).replace(/^./, (c) => c.toUpperCase()) + " " + d.getFullYear();
    return withTime ? s + ", " + pad(d.getHours()) + ":" + pad(d.getMinutes()) : s;
  }
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysBetween = (now, d) => Math.round((startOfDay(d) - startOfDay(now)) / DAY);
  function daysLeft(n) {
    if (n === 0) return "today";
    if (n === 1) return "tomorrow";
    return n > 0 ? "in " + n + " days" : Math.abs(n) + " days ago";
  }

  function deadlineTable(rows, now) {
    const out = ["| Date | When | Course | What |", "|---|---|---|---|"];
    rows.forEach((r) => out.push("| " + fmtDate(r.date, r.hasTime) + " | " + daysLeft(daysBetween(now, r.date)) + " | " +
      cell(r.course) + " | " + cell(r.label + ": " + r.what) + (r.source === "brief PDF" ? " _(brief)_" : "") + " |"));
    return out.join("\n");
  }

  function courseSection(c, now) {
    const B = globalThis.HTBundle;
    const pages = c.pages || [];
    const title = oneLine(c.courseTitle || "Course " + c.courseId);
    const out = ["### " + title, ""];
    const when = Date.parse(c.updatedAt || c.startedAt || "");
    const age = when ? daysBetween(new Date(when), now) : null;
    const meta = [pages.length + " pages captured"];
    if (age != null) meta.push("captured " + (age <= 0 ? "today" : age + " day" + (age === 1 ? "" : "s") + " ago"));
    out.push("_" + meta.join(" · ") + "_", "");
    if (age != null && age > 7) out.push("> Captured over a week ago: new deadlines or files may be missing. Recapture to refresh.", "");
    const briefs = B ? pages.filter((p) => B.assignmentChecklist(p)) : [];
    briefs.forEach((p) => {
      out.push("**Assignment: " + oneLine(p.title) + "**", "");
      out.push(B.assignmentChecklist(p).replace(/^### .*\n\n/, "").trim(), "");
    });
    if (!briefs.length) out.push("_No assignment brief with P/M/D criteria was found in this course._", "");
    const topics = pages.filter((p) => p.type === "lecture" || p.type === "page").map((p) => oneLine(p.title));
    if (topics.length) out.push("Topics (in course order): " + topics.slice(0, 60).join(" · ") + (topics.length > 60 ? " · …" : ""), "");
    return out.join("\n");
  }

  // sisPages: [{ path, title, md, savedAt }] saved when the student copied an SIS page.
  function sisSection(sisPages, now) {
    if (!(sisPages || []).length) return "_No SIS pages saved yet. Open your timetable on sis.htu.edu.jo and press **Copy page for AI** once; it is kept here for the planner._\n";
    return sisPages.map((s) => {
      const body = String(s.md || "").replace(/^<!--[^\n]*-->\s*/, "").replace(/^# [^\n]*\n+/, "").replace(/^(#{1,4}) /gm, (m, h) => "#".repeat(Math.min(6, h.length + 3)) + " ");
      const saved = Date.parse(s.savedAt || "");
      return "### SIS: " + oneLine(s.title || s.path) + "\n\n_saved " + (saved ? fmtDate(new Date(saved)) : "earlier") + "_\n\n" + body.trim() + "\n";
    }).join("\n");
  }

  function plannerMarkdown(input) {
    input = input || {};
    const now = input.now ? new Date(input.now) : new Date();
    const crawls = (input.crawls || []).filter((c) => c && (c.pages || []).length)
      .sort((a, b) => oneLine(a.courseTitle).localeCompare(oneLine(b.courseTitle)));
    const { items, unread } = collectDeadlines(crawls);
    const soon = items.filter((r) => { const n = daysBetween(now, r.date); return n >= 0 && n <= 14; });
    const later = items.filter((r) => daysBetween(now, r.date) > 14);
    const passed = items.filter((r) => { const n = daysBetween(now, r.date); return n < 0 && n >= -14; });

    const out = [
      "---",
      "type: semester_plan",
      "generated_at: " + now.toISOString(),
      "courses: " + crawls.length,
      "deadlines: " + items.length,
      "sis_pages: " + (input.sis || []).length,
      "---",
      "",
    ];
    if (input.pack && input.pack.trim()) out.push("<!-- CONTEXT PACK -->", input.pack.trim(), "");
    out.push("# Semester plan", "", "Today: **" + fmtDate(now) + "**", "");
    out.push("## Next 14 days", "", soon.length ? deadlineTable(soon, now) : "_No dates in the next 14 days._", "");
    if (later.length) out.push("## Later this semester", "", deadlineTable(later, now), "");
    if (passed.length) out.push("## Passed in the last 14 days", "", deadlineTable(passed, now), "");
    if (unread.length) out.push("## Dates I could not read", "", unread.map((u) => "- " + u.course + " · " + u.what + ": " + u.text).join("\n"), "");
    out.push("## Courses", "", crawls.length ? crawls.map((c) => courseSection(c, now)).join("\n") : "_No courses captured yet._", "");
    const sisText = sisSection(input.sis, now);
    out.push("## SIS", "", globalThis.HTBundle ? HTBundle.stripLinks(sisText) : sisText);
    return out.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "") + "\n";
  }

  const api = { plannerMarkdown, parseMoodleDate, briefDates, collectDeadlines };
  globalThis.HTPlanner = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
