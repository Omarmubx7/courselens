// SIS (sis.htu.edu.jo) course list reader. STRICTLY read-only:
// never fills, clicks or submits anything. Adds one floating button that
// copies the visible results table as Markdown for the student's AI.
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
    doc.querySelectorAll("#t1 tbody tr").forEach((tr) => {
      const row = {};
      tr.querySelectorAll("td").forEach((td) => {
        const key = (td.getAttribute("data-label") || "").trim();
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

  function injectButton(doc) {
    if (doc.getElementById("htu-sis-copy")) return;
    const btn = doc.createElement("button");
    btn.id = "htu-sis-copy";
    btn.textContent = "Copy course list for AI";
    btn.style.cssText =
      "position:fixed;right:16px;bottom:16px;z-index:2147483647;padding:12px 16px;border:0;border-radius:10px;" +
      "background:#1a56db;color:#fff;font:600 13px system-ui;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35)";
    btn.addEventListener("click", async () => {
      const parsed = parseResults(doc);
      const md = toMarkdown(parseFilters(doc), parsed);
      try {
        await copyText(md);
        btn.textContent = "Copied! (" + parsed.rows.length + " sections)";
      } catch (e) {
        btn.textContent = "Copy failed — select & copy manually";
      }
      setTimeout(() => { btn.textContent = "Copy course list for AI"; }, 2500);
    });
    doc.body.appendChild(btn);
  }

  const api = { parseFilters, parseResults, toMarkdown };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalThis.HTUSIS = api;

  if (typeof document !== "undefined" && document.getElementById("ctl00_ContentPlaceHolder1_txtCRS_No")) {
    injectButton(document);
  }
})();
