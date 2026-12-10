// SIS (sis.htu.edu.jo) page reader. Read-only: never registers, drops or changes
// anything. The only thing it presses is the course page's own Search button,
// when the student asks for many course numbers at once. One floating button copies what the student
// sees as Markdown for their AI: the course-search table gets a tailored
// table, every other page a generic text + tables export.
(function () {
  const ID_PREFIX = "ctl00_ContentPlaceHolder1_";
  const byId = (doc, suffix) => doc.getElementById(ID_PREFIX + suffix);

  function selectedText(sel) {
    if (!sel || sel.selectedIndex < 0) return "";
    return (sel.options[sel.selectedIndex].textContent || "").trim();
  }

  function parseFilters(doc) {
    const val = (suffix) => { const el = byId(doc, suffix); return el ? String(el.value || "").trim() : ""; };
    const text = (suffix) => selectedText(byId(doc, suffix));
    return {
      searchType: text("cmbSearchType"),
      year: text("ddlYear"),
      semester: text("ddlSem"),
      college: text("DdlColl"),
      department: text("ddlSection"),
      courseNo: val("txtCRS_No"),
      courseName: val("txtCRS_Name"),
    };
  }

  function parseResults(doc) {
    const rows = [];
    const table = doc.getElementById("t1");
    const heads = table ? Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent || "").replace(/\s+/g, " ").trim()) : [];
    doc.querySelectorAll("#t1 tbody tr").forEach((tr) => {
      const row = {};
      tr.querySelectorAll("td").forEach((td, i) => {
        const key = (td.getAttribute("data-label") || heads[i] || "").trim();
        const value = (td.textContent || "").replace(/\s+/g, " ").trim();
        if (key && value) row[key] = value;
      });
      if (Object.keys(row).length) rows.push(row);
    });
    const countEl = byId(doc, "lblRecoredCount");
    const m = countEl ? /(\d+)/.exec(countEl.textContent || "") : null;
    return { rows, declared: m ? Number(m[1]) : null };
  }

  const CELL = (row, key) => (row[key] || "").replace(/\|/g, "\\|");

  function toMarkdown(filters, parsed, capturedAt) {
    const f = filters || {};
    const meta = [
      f.year && "Year " + f.year,
      f.semester && "Semester " + f.semester,
      f.college && f.college !== "Please select the school" ? f.college : "",
      f.department && !/select the department/i.test(f.department) ? f.department : "",
      f.courseNo && "course #" + f.courseNo,
      f.courseName && 'name "' + f.courseName + '"',
    ].filter(Boolean).join(" · ");
    const lines = [
      "<!-- SIS course list · captured " + (capturedAt || new Date().toISOString()) + " -->",
      "",
      "# SIS course list",
      meta ? "Filters: " + meta : "",
      "",
    ];
    const rows = (parsed && parsed.rows) || [];
    if (!rows.length) {
      lines.push("_No results on the page yet — run a search on the SIS first._");
      return lines.join("\n") + "\n";
    }
    lines.push("Records: " + rows.length + (parsed.declared != null ? " (site reports " + parsed.declared + ")" : ""));
    lines.push("");
    lines.push("| Course | Sec | Theoretical | Name | Hours | Instructor | Time / Room | Prerequisite |");
    lines.push("|---|---|---|---|---|---|---|---|");
    rows.forEach((r) => {
      lines.push(
        "| " + CELL(r, "Course Number") + " | " + CELL(r, "Section Number") + " | " + CELL(r, "Theoretical") + " | " +
        CELL(r, "Course Name") + " | " + CELL(r, "Hours") + " | " + CELL(r, "Instructor Name") + " | " +
        CELL(r, "Time / Classroom") + " | " + CELL(r, "Prerequisite Course") + " |"
      );
    });
    lines.push("");
    return lines.join("\n");
  }

  const isCourseSearch = (doc) => !!byId(doc, "txtCRS_No");
  // Signed-in pages carry the SIS side menu; a stray password field (change-password box) is not a login page.
  const isLoginPage = (doc) => !!doc.querySelector("input[type=password]") && !doc.querySelector(".main-sidebar, #ctl00_ContentPlaceHolder1_txtCRS_No");

  // Any other SIS page (schedule, study plan, marks, registration, …): copy what the
  // student can see. Layout chrome is dropped; read-only textboxes and dropdowns
  // (SIS shows data in them) become their visible value. Nothing is clicked or sent.
  function genericMarkdown(doc, capturedAt) {
    const root = (doc.querySelector("main") || doc.querySelector("form") || doc.body).cloneNode(true);
    root.querySelectorAll("script,style,noscript,nav,header,footer,img,svg,.navbar,.sidebar,.menu,.modal,[hidden],[aria-hidden=true],[style*='display:none'],[style*='display: none'],#htu-sis-copy")
      .forEach((el) => el.remove());
    root.querySelectorAll("input,select,textarea").forEach((el) => {
      const type = (el.getAttribute("type") || "").toLowerCase();
      let value = "";
      if (el.tagName === "SELECT") value = el.selectedIndex >= 0 && el.options[el.selectedIndex] ? el.options[el.selectedIndex].textContent : "";
      else if (!/^(hidden|password|submit|button|image|reset|file|checkbox|radio)$/.test(type)) value = el.value || el.getAttribute("value") || "";
      const span = doc.createElement("span");
      span.textContent = String(value).trim() ? " " + String(value).trim() + " " : "";
      el.replaceWith(span);
    });
    const md = globalThis.htmlToMd ? globalThis.htmlToMd(root, { baseUrl: doc.location ? doc.location.href : "" }) : (root.textContent || "").replace(/\s+/g, " ").trim();
    const title = (((doc.querySelector("h1,h2,.page-title") || {}).textContent) || doc.title || "SIS page").replace(/\s+/g, " ").trim();
    const path = doc.location ? doc.location.pathname : "";
    return [
      "<!-- SIS page " + path + " · captured " + (capturedAt || new Date().toISOString()) + " -->",
      "",
      "# SIS: " + title,
      "",
      md || "_Nothing readable on this page yet._",
      "",
    ].join("\n");
  }

  function pageMarkdown(doc, capturedAt) {
    if (isLoginPage(doc)) return { error: "Sign in to the SIS first, then open the page you want." };
    const path = doc.location ? doc.location.pathname : "";
    if (isCourseSearch(doc)) {
      const parsed = parseResults(doc);
      return { md: toMarkdown(parseFilters(doc), parsed, capturedAt), count: parsed.rows.length, path, title: "Course list" };
    }
    const md = genericMarkdown(doc, capturedAt);
    return { md, path, title: (/^# SIS: (.*)$/m.exec(md) || [])[1] || path };
  }

  // Keep the last copy of each SIS page locally (one per page path) so the
  // semester planner can include the timetable without asking again.
  function remember(r) {
    if (!r || !r.md || !r.path || typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) return;
    const key = "sis:" + r.path.toLowerCase();
    try { chrome.storage.local.set({ [key]: { path: r.path, title: r.title, md: r.md, savedAt: new Date().toISOString() } }); }
    catch (e) { /* storage is optional for copying */ }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy") ? resolve() : reject(new Error("copy failed")); }
      catch (e) { reject(e); }
      ta.remove();
    });
  }

  // --- Batch course search --------------------------------------------------
  // The student types many course numbers; we run the page's own Search for
  // each one (same form, same session, one at a time, slow) and collect the
  // offered sections. Searches only read; nothing is registered or changed.
  const MAX_COURSES = 40;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function parseCourseNumbers(text) {
    const seen = new Set();
    (String(text || "").match(/\d{5,10}/g) || []).forEach((n) => seen.add(n));
    return Array.from(seen).slice(0, MAX_COURSES);
  }

  // Why a search came back empty, in words the student (and we) can act on.
  function emptyNote(page) {
    const f = parseFilters(page);
    const bits = [];
    if (f.year || f.semester) bits.push("SIS searched Year " + (f.year || "?") + " · " + (f.semester || "?"));
    const said = ["lblRecoredCount", "lblMsg", "lblError"].map((s) => byId(page, s)).filter(Boolean)
      .map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);
    if (said.length) bits.push('said "' + said.join(" / ").slice(0, 120) + '"');
    if (!page.getElementById("t1") && !byId(page, "txtCRS_No")) bits.push("answer was not the course search page (" + ((page.title || "").trim() || "no title") + ")");
    return bits.join("; ");
  }

  // The term every search will use: whatever is selected on the page right now.
  function termLabel(doc) {
    const f = parseFilters(doc);
    return [f.year && "Year " + f.year, f.semester && "Semester " + f.semester].filter(Boolean).join(" · ") || "the term selected above";
  }

  // The batch runs in the visible page, exactly like the student would do it:
  // type the number in "Course Number", press Search, read the table, next.
  // Each Search reloads the page, so progress lives in chrome.storage.local
  // and this script picks it up again on every load.
  const JOB_KEY = "sisBatchJob";
  const BATCH_DELAY_MS = 2000;
  const JOB_MAX_AGE_MS = 30 * 60 * 1000;
  const hasStore = () => typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  async function loadJob() { if (!hasStore()) return null; const r = await chrome.storage.local.get(JOB_KEY); return r[JOB_KEY] || null; }
  async function saveJob(job) { if (hasStore()) await chrome.storage.local.set({ [JOB_KEY]: job }); }
  async function clearJob() { if (hasStore()) await chrome.storage.local.remove(JOB_KEY); }

  function newJob(numbers) {
    return { numbers, i: 0, results: [], awaiting: false, stop: false, startedAt: new Date().toISOString() };
  }

  // Pure: given the page that just loaded and the saved job, record the answer
  // to the search we pressed (if any) and say what to do next.
  function nextStep(doc, job) {
    job = JSON.parse(JSON.stringify(job));
    const courseNo = job.numbers[job.i];
    if (isLoginPage(doc)) {
      if (courseNo) job.results.push({ courseNo, rows: [], error: "signed out of the SIS" });
      return { action: "finish", job };
    }
    if (job.awaiting && courseNo) {
      const box = byId(doc, "txtCRS_No");
      const typed = box ? String(box.value || "").trim() : "";
      if (typed === courseNo) {
        const rows = parseResults(doc).rows.filter((r) => !r["Course Number"] || r["Course Number"] === courseNo);
        job.results.push({ courseNo, rows, note: rows.length ? "" : emptyNote(doc) });
      } else {
        job.results.push({ courseNo, rows: [], error: "the SIS page did not show this search (" + (doc.title || "no title").trim() + ")" });
      }
      job.i += 1;
      job.awaiting = false;
    }
    if (job.stop || job.i >= job.numbers.length) return { action: "finish", job };
    return { action: "search", job, courseNo: job.numbers[job.i] };
  }

  function offeredTitle(f) { return "Offered sections" + (f.semester ? " (" + f.year + " " + f.semester + ")" : ""); }
  function offeredFile(f) { return "htu-sections" + (f.year ? "-" + f.year : "") + (f.semester ? "-" + f.semester.toLowerCase().replace(/\s+/g, "-") : "") + ".txt"; }

  async function finishBatch(doc, job, ui) {
    await clearJob();
    const filters = parseFilters(doc);
    const results = (job && job.results) || [];
    const md = batchMarkdown(filters, results);
    remember({ path: "/Classes.aspx#offered", title: offeredTitle(filters), md });
    if (!ui.noDownload) downloadText(doc, md, offeredFile(filters));
    const found = results.filter((r) => r.rows.length).length;
    ui.done(md, (job && job.stop ? "Stopped. " : "Done. ") + found + " of " + results.length + " courses found in " + termLabel(doc) + ". " +
      (found ? "Saved as .txt. Press Copy, then paste it into your AI." : "Nothing found: check the year/semester on the page, then search again."));
    return md;
  }

  // One step per page load. Returns what it did (for tests).
  async function runBatch(doc, opts) {
    const o = Object.assign({ delayMs: BATCH_DELAY_MS, ui: null }, opts || {});
    const ui = o.ui || panelUi(doc);
    let job = await loadJob();
    if (!job) return "idle";
    if (Date.now() - Date.parse(job.startedAt || 0) > JOB_MAX_AGE_MS) { await clearJob(); return "expired"; }
    let step = nextStep(doc, job);
    if (step.action === "finish") { await finishBatch(doc, step.job, ui); return "finished"; }
    await saveJob(step.job);
    ui.progress(step.job);
    if (step.job.i > 0 && o.delayMs) await sleep(o.delayMs); // human pace between searches
    job = await loadJob();
    if (!job || job.stop) { await finishBatch(doc, job || step.job, ui); return "stopped"; }
    const box = byId(doc, "txtCRS_No");
    const search = byId(doc, "btnSearch");
    if (!box || !search) { job.stop = true; await finishBatch(doc, job, ui); return "no-form"; }
    box.value = step.courseNo;
    const name = byId(doc, "txtCRS_Name");
    if (name) name.value = "";
    job.awaiting = true;
    await saveJob(job);
    search.click(); // the page's own Search: the browser submits and reloads
    return "searching";
  }

  const TIMETABLE_TASK = [
    "## Your task: help me build my timetable",
    "",
    "Below are the sections offered for the courses I need, from HTU's SIS course search.",
    "1. Pick **one section per course** with **no time clashes**. Read the Time / Room column carefully (days and times).",
    "2. Show the result as a weekly grid (Day × time) plus a list: course, section, instructor, time, room.",
    "3. Give 2–3 good alternatives (e.g. fewer days on campus, no early mornings, compact days) and say the trade-off of each.",
    "4. Flag courses whose prerequisite I may be missing, and any course with no section or only clashing sections.",
    "5. Before choosing, ask me my preferences (days off, earliest/latest time, preferred instructors) if I have not given them.",
    "Use only the sections listed here. Seats and sections can change; I will double-check on the SIS before registering.",
  ].join("\n");

  function batchMarkdown(filters, results, capturedAt) {
    const f = filters || {};
    const found = results.filter((r) => r.rows.length);
    const sections = found.reduce((n, r) => n + r.rows.length, 0);
    const term = [f.year && "Year " + f.year, f.semester && "Semester " + f.semester].filter(Boolean).join(" · ");
    const out = [
      "<!-- SIS offered sections · captured " + (capturedAt || new Date().toISOString()) + " -->",
      "",
      TIMETABLE_TASK,
      "",
      "# Offered sections" + (term ? " — " + term : ""),
      "",
      "Courses searched: " + results.length + " · found: " + found.length + " · sections: " + sections,
      "",
    ];
    found.forEach((r) => {
      const name = r.rows[0]["Course Name"] || "";
      out.push("## " + r.courseNo + (name ? " — " + name : "") + " (" + r.rows.length + " section" + (r.rows.length === 1 ? "" : "s") + ")", "");
      out.push("| Sec | Theoretical | Hours | Instructor | Time / Room | Prerequisite |", "|---|---|---|---|---|---|");
      r.rows.forEach((row) => out.push("| " + [CELL(row, "Section Number"), CELL(row, "Theoretical"), CELL(row, "Hours"),
        CELL(row, "Instructor Name"), CELL(row, "Time / Classroom"), CELL(row, "Prerequisite Course")].join(" | ") + " |"));
      out.push("");
    });
    const missing = results.filter((r) => !r.rows.length);
    if (missing.length) {
      out.push("## Not found", "");
      missing.forEach((r) => out.push("- " + r.courseNo + (r.error ? " (error: " + r.error + ")" : " (no sections in this term, or wrong number" + (r.note ? "; " + r.note : "") + ")")));
      out.push("", "_If you expected sections: check the year and semester selected on the SIS page, then search again._");
      out.push("");
    }
    return out.join("\n");
  }

  function downloadText(doc, text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = doc.createElement("a");
    a.href = url; a.download = filename;
    doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const START_LABEL = "Search all and save .txt";

  function injectBatchPanel(doc) {
    if (doc.getElementById("htu-sis-batch") || !isCourseSearch(doc)) return;
    const box = doc.createElement("div");
    box.id = "htu-sis-batch";
    box.style.cssText = "position:fixed;right:16px;bottom:70px;z-index:2147483647;width:300px;padding:12px;border-radius:12px;" +
      "background:rgba(255,255,255,.72);border:1px solid rgba(255,255,255,.9);-webkit-backdrop-filter:blur(18px) saturate(160%);backdrop-filter:blur(18px) saturate(160%);" +
      "box-shadow:0 14px 40px rgba(117,34,43,.22),inset 0 1px 0 rgba(255,255,255,.95);font:13px system-ui;color:#172033;display:none";
    const panelHtml =
      "<b>Search many courses</b>" +
      "<div style='font-size:12px;color:#64748b;margin:4px 0 6px'>1) Pick the year and semester on the page. 2) Paste course numbers (any separator, max " + MAX_COURSES + "). " +
      "It types each one in Course Number and presses Search for you, every 2 s. Nothing is registered.</div>" +
      "<textarea id='htu-sis-nums' rows='4' style='width:100%;box-sizing:border-box;font:12px monospace;border-radius:8px;border:1px solid rgba(148,163,184,.6);background:rgba(255,255,255,.8);padding:6px' placeholder='40201360 40201341 …'></textarea>" +
      "<div id='htu-sis-bstatus' style='font-size:12px;margin:6px 0;min-height:16px'></div>" +
      "<button id='htu-sis-bstart' style='width:100%;padding:9px;border-radius:10px;font-weight:600;cursor:pointer;background:linear-gradient(135deg,rgba(210,35,52,.92),rgba(213,56,85,.88));color:#fff;border:1px solid rgba(255,255,255,.35);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 8px 22px rgba(210,35,52,.35),inset 0 1px 0 rgba(255,255,255,.45)'>" + START_LABEL + "</button>" +
      "<button id='htu-sis-bcopy' style='display:none;width:100%;margin-top:6px;padding:9px;border-radius:10px;font-weight:600;cursor:pointer;background:rgba(255,255,255,.6);color:#b92433;border:1px solid rgba(255,255,255,.9);-webkit-backdrop-filter:blur(12px) saturate(160%);backdrop-filter:blur(12px) saturate(160%);box-shadow:0 8px 22px rgba(117,34,43,.18),inset 0 1px 0 rgba(255,255,255,.95)'>Copy for AI</button>";
    // Fixed markup of our own; parsed rather than set through innerHTML.
    box.append(...new DOMParser().parseFromString(panelHtml, "text/html").body.childNodes);
    doc.body.appendChild(box);
    const toggle = doc.createElement("button");
    toggle.id = "htu-sis-batch-toggle";
    toggle.textContent = "Search many courses";
    toggle.style.cssText = "position:fixed;right:230px;bottom:16px;z-index:2147483647;padding:12px 16px;border-radius:12px;font:600 13px system-ui;cursor:pointer;" +
      "background:rgba(255,255,255,.6);color:#b92433;border:1px solid rgba(255,255,255,.9);-webkit-backdrop-filter:blur(12px) saturate(160%);backdrop-filter:blur(12px) saturate(160%);box-shadow:0 8px 22px rgba(117,34,43,.18),inset 0 1px 0 rgba(255,255,255,.95)";
    toggle.addEventListener("click", () => {
      box.style.display = box.style.display === "none" ? "" : "none";
      panelUi(doc).say("Will search in: " + termLabel(doc) + ". Wrong term? Change the year/semester on the page first.");
    });
    doc.body.appendChild(toggle);

    doc.getElementById("htu-sis-bstart").addEventListener("click", async () => {
      const ui = panelUi(doc);
      const running = await loadJob();
      if (running) { running.stop = true; await saveJob(running); ui.say("Stopping after this course…"); return; }
      const numbers = parseCourseNumbers(doc.getElementById("htu-sis-nums").value);
      if (!numbers.length) return ui.say("Paste at least one course number.");
      await saveJob(newJob(numbers));
      runBatch(doc).catch((e) => ui.say("Stopped: " + ((e && e.message) || e)));
    });
  }

  // The panel's controls, found fresh each time (the page reloads between searches).
  function panelUi(doc) {
    const $ = (id) => doc.getElementById(id);
    const say = (t) => { const s = $("htu-sis-bstatus"); if (s) s.textContent = t; };
    return {
      say,
      progress(job) {
        const box = $("htu-sis-batch");
        if (box) box.style.display = "";
        const ta = $("htu-sis-nums");
        if (ta && !ta.value) ta.value = job.numbers.join(" ");
        const start = $("htu-sis-bstart");
        if (start) start.textContent = "Stop";
        say("Searching " + job.numbers[job.i] + " in " + termLabel(doc) + " (" + (job.i + 1) + " of " + job.numbers.length + ")… " +
          job.results.filter((r) => r.rows.length).length + " found so far.");
      },
      done(md, message) {
        const box = $("htu-sis-batch");
        if (box) box.style.display = "";
        const start = $("htu-sis-bstart");
        if (start) start.textContent = START_LABEL;
        say(message);
        const copy = $("htu-sis-bcopy");
        if (copy) {
          copy.style.display = "";
          copy.onclick = async () => {
            try { await copyText(md); copy.textContent = "Copied! Paste it into your AI"; }
            catch (e) { copy.textContent = "Copy failed: open the .txt instead"; }
          };
        }
      },
    };
  }

  function injectButton(doc) {
    if (doc.getElementById("htu-sis-copy")) return;
    const btn = doc.createElement("button");
    btn.id = "htu-sis-copy";
    const label = isCourseSearch(doc) ? "Copy course list for AI" : "Copy page for AI";
    btn.textContent = label;
    btn.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:12px 16px;border-radius:12px;font:600 13px system-ui;cursor:pointer;" +
      "background:linear-gradient(135deg,rgba(210,35,52,.92),rgba(213,56,85,.88));color:#fff;border:1px solid rgba(255,255,255,.35);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);box-shadow:0 8px 22px rgba(210,35,52,.35),inset 0 1px 0 rgba(255,255,255,.45)";
    btn.addEventListener("click", async () => {
      const r = pageMarkdown(doc);
      remember(r);
      try {
        await copyText(r.md);
        btn.textContent = r.count != null ? "Copied! (" + r.count + " sections)" : "Copied!";
      } catch (e) {
        btn.textContent = "Copy failed — select & copy manually";
      }
      setTimeout(() => { btn.textContent = label; }, 2500);
    });
    doc.body.appendChild(btn);
  }

  const api = { parseFilters, parseResults, toMarkdown, genericMarkdown, pageMarkdown, parseCourseNumbers, nextStep, newJob, runBatch, batchMarkdown };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.HTUSIS = api;

  if (typeof document !== "undefined" && document.body && !isLoginPage(document)) {
    injectButton(document);
    injectBatchPanel(document);
    // Continue a batch search that pressed Search before this page loaded.
    if (isCourseSearch(document)) runBatch(document).catch(() => {});
  }
  // The popup's big button asks for the same text.
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, sender, reply) => {
      if (msg && msg.action === "sisMarkdown") { const r = pageMarkdown(document); remember(r); reply(r); }
      if (msg && msg.action === "sisBatchOpen") {
        injectBatchPanel(document);
        const box = document.getElementById("htu-sis-batch");
        if (box) { box.style.display = ""; const s = document.getElementById("htu-sis-bstatus"); if (s) s.textContent = "Will search in: " + termLabel(document) + ". Wrong term? Change the year/semester on the page first."; const ta = document.getElementById("htu-sis-nums"); if (ta) ta.focus(); }
        reply({ ok: !!box });
      }
    });
  }
})();
