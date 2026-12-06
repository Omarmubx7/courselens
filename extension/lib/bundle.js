// Builds one Markdown bundle from a crawled course ({ courseId, courseTitle, pages[] }).
// Also merges every page's videos into a found_videos.txt-compatible list.
(function () {
  const oneLine = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();

  // Match content/extract.js: the trailing section label is not part of the pack key.
  function courseCode(name) {
    return slug(String(name || "").replace(/\s*\([^)]*\)\s*$/, ""));
  }

  function frontMatter(crawl, capturedAt, extra) {
    const lines = [
      "---",
      "type: course_bundle",
      "course: " + JSON.stringify(oneLine(crawl.courseTitle || "Course " + (crawl.courseId || ""))),
      "course_id: " + String(crawl.courseId == null ? "" : crawl.courseId),
      "course_code: " + courseCode(crawl.courseTitle || ""),
      "source_url: " + (crawl.homeUrl || ""),
      "captured_at: " + capturedAt,
      "pages: " + ((crawl.pages || []).length),
    ];
    if (extra && extra.transcripts) lines.push("transcripts: " + extra.transcripts);
    lines.push("---");
    return lines.join("\n");
  }

  function slug(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  // One place that assembles the context pack text (popup and service worker both use it).
  function packMarkdown(parts, profile) {
    profile = profile || {};
    const body = (parts || []).filter((t) => t && String(t).trim()).map((t) => String(t).trim()).join("\n\n");
    // Only fields the student filled in; "n/a" lines are noise for the AI.
    const lines = ["## Student profile"];
    if (profile.major) lines.push("- Major: " + profile.major);
    // Codes are internal pack keys; the AI should see the real course names.
    const names = profile.courseNames || {};
    const courses = String(profile.courses || "").split(",").map((c) => c.trim()).filter(Boolean)
      .map((c) => oneLine(names[c] || c.replace(/-/g, " ")));
    if (courses.length) lines.push("- Courses: " + courses.join("; "));
    lines.push("- Language: " + (profile.language || "English"));
    return (body ? body + "\n\n" : "") + lines.join("\n");
  }

  // Same rule as lib/transcripts.js; kept local so this file loads standalone.
  function videoId(url) {
    if (globalThis.HTTranscripts) return globalThis.HTTranscripts.idFromUrl(url);
    const m = /(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/i.exec(String(url || ""));
    return m ? m[1] : "";
  }

  // A brief can be an assign page or a PDF resource; both carry the criteria table.
  function looksLikeBrief(page) {
    const md = (page && page.markdown) || "";
    if (page && page.type === "assignment") return /\b[PMD]\d/.test(md);
    return /\bP1\b/.test(md) && /\bM1\b/.test(md) &&
      /(assessment criteria|pass\s+merit\s+distinction)/i.test(md);
  }

  // Extract Pearson-style Pass/Merit/Distinction criteria. Works on one-per-line
  // briefs ("P1: ...") and on PDF text where the whole table is one run-on line:
  // each criterion ends where the next P/M/D or LO label starts.
  function parseCriteria(page) {
    if (!looksLikeBrief(page)) return [];
    const md = String(page.markdown || "");
    const criteria = { P: [], M: [], D: [] };
    const labelRe = /(?:^|[\s(|])([PMD])(\d{1,2})(?=[:\s.)\]])/g;
    const marks = [];
    let m;
    while ((m = labelRe.exec(md)) !== null) marks.push({ grade: m[1], num: Number(m[2]), at: labelRe.lastIndex });
    marks.forEach((mk, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].at - (marks[i + 1].grade.length + String(marks[i + 1].num).length) : md.length;
      let text = md.slice(mk.at, end).replace(/^[:\s.)\]]+/, "");
      text = text.split(/\n|\bLO\d\b|\bSCH-\d|\|/)[0].replace(/\s+/g, " ").trim().slice(0, 300);
      if (text.length >= 5 && !criteria[mk.grade].some((c) => c.num === mk.num)) criteria[mk.grade].push({ num: mk.num, text });
    });
    const all = [
      ...criteria.P.sort((a, b) => a.num - b.num).map((c) => ({ label: "P" + c.num, text: c.text })),
      ...criteria.M.sort((a, b) => a.num - b.num).map((c) => ({ label: "M" + c.num, text: c.text })),
      ...criteria.D.sort((a, b) => a.num - b.num).map((c) => ({ label: "D" + c.num, text: c.text })),
    ];
    return all;
  }

  function assignmentChecklist(page) {
    const all = parseCriteria(page);
    if (!all.length) return "";
    const out = ["### Pass/Merit/Distinction Checklist", ""];
    all.forEach((c) => { out.push("- [ ] **" + c.label + "**: " + c.text); });
    out.push("");
    return out.join("\n");
  }

  // The command verb sets the depth Pearson expects ("Critically evaluate" > "Describe").
  function commandVerb(text) {
    const m = /^(critically\s+\w+|[A-Za-z]+)/i.exec(String(text || "").trim());
    return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : "";
  }

  // Every criterion from every brief in one table near the top, so the AI's
  // target is explicit before it reads the course: all of P, then M, then D.
  function criteriaTarget(pages) {
    const briefs = [];
    (pages || []).forEach((p, i) => {
      const crit = parseCriteria(p);
      if (crit.length) briefs.push({ n: i + 1, title: oneLine(p.title || "Assignment brief"), crit });
    });
    if (!briefs.length) return "";
    const count = (b, g) => b.crit.filter((c) => c.label[0] === g).length;
    const out = ["## Criteria target (every criterion, from the briefs)", "",
      "_Goal: the student earns **all** of these. Quoted from the brief section shown; check wording there before relying on it._", ""];
    briefs.forEach((b) => {
      out.push("### §" + b.n + " " + b.title + " — " + count(b, "P") + " P · " + count(b, "M") + " M · " + count(b, "D") + " D", "");
      out.push("| ID | Verb | Criterion (from the brief) | Status |", "|---|---|---|---|");
      b.crit.forEach((c) => out.push("| " + c.label + " | " + commandVerb(c.text) + " | " + c.text.replace(/\|/g, "/") + " | not started |"));
      out.push("");
    });
    return out.join("\n");
  }

  // PDF text arrives one paragraph per page. Slide decks and forms repeat the
  // same header on every page ("SCH-01-04, Rev.1.0", a copyright line + page
  // number) and sometimes whole duplicate slides; PDF.js also spaces hyphens
  // ("data - driven"). Remove that noise so the AI reads content, not chrome.
  function cleanPdfText(md) {
    const parts = String(md || "").split(/\n\n+/);
    const head = parts[0] && /^PDF text \(/.test(parts[0]) ? [parts.shift()] : [];
    if (parts.length >= 3) {
      const words = parts.map((p) => p.split(/\s+/));
      let n = 0;
      while (n < 30 && words.every((w) => w.length > n + 1 && w[n] === words[0][n])) n++;
      // A page header ends in a code, year or revision ("Rev.1.0", "2024");
      // shared ordinary words after it ("Week") are content and stay.
      while (n > 0 && !/\d|©/.test(words[0][n - 1])) n--;
      if (n >= 2) parts.forEach((p, i) => {
        let rest = words[i].slice(n);
        if (/^\d{1,4}$/.test(rest[0] || "")) rest = rest.slice(1); // page number after the header
        parts[i] = rest.join(" ");
      });
      const re = /^(SCH\s*-\s*\d+\s*-\s*\d+\s*,\s*Rev\.?\s*[\d.]+)\s*/;
      if (parts.filter((p) => re.test(p)).length >= 2) parts.forEach((p, i) => { parts[i] = p.replace(re, ""); });
    }
    const seen = new Set();
    const kept = parts.filter((p) => {
      const key = p.trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((p) => p.replace(/([A-Za-z]) - (?=[a-z])/g, "$1-").replace(/\s+SCH\s*-\s*01\s*-\s*0\d\s*,\s*Rev\.?\s*[\d.]+\s*$/, ""));
    return head.concat(kept).join("\n\n");
  }

  // extract.js marks video-only pages with a placeholder; in a bundle the
  // transcript (or the one video link below) carries that information.
  function stripVideoPlaceholders(md) {
    return String(md || "")
      .replace(/^> This page embeds video content\.[^\n]*\n?/m, "")
      .replace(/^\[Embedded video\]\([^)]*\)\s*$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // Moodle pages carry their own h1-h3 headings (a quiz page starts with "## <course> Quiz");
  // left as-is they look like new bundle sections. Push them below the "## N." level.
  function demoteHeadings(md) {
    let fence = false;
    return String(md || "").split("\n").map((line) => {
      if (/^\s*```/.test(line)) fence = !fence;
      if (fence) return line;
      return line.replace(/^(#{1,4}) /, (m, h) => "#".repeat(Math.min(6, h.length + 2)) + " ");
    }).join("\n");
  }

  // A resource whose text could not be captured (.docx, .xlsx, .csv, scanned PDF):
  // the AI should know it exists but is unreadable, so it asks instead of guessing.
  function unreadableFile(page) {
    if (!page || page.type !== "resource" || stripVideoPlaceholders(page.markdown)) return "";
    const m = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(String(page.source_url || ""));
    return m ? "." + m[1].toLowerCase() : "file";
  }

  function pageSection(page, index, transcripts) {
    const out = ["## " + (index + 1) + ". " + oneLine(page.title || "Untitled"), ""];
    // One compact meta line instead of four bullet lines per page.
    const meta = [page.type, page.section && oneLine(page.section)].filter(Boolean);
    if (page.source_url) meta.push("[source](" + page.source_url + ")");
    if (meta.length) out.push("_" + meta.join(" · ") + "_", "");

    let body = stripVideoPlaceholders(page.markdown);
    if (/^PDF text \(/.test(body)) body = cleanPdfText(body);
    else body = demoteHeadings(body);
    if (body) out.push(body, "");
    const unreadable = unreadableFile(page);
    if (unreadable) out.push("_Not readable here (" + unreadable + "). Ask the student to paste its text if you need it._", "");

    (page.deadlines || []).forEach((d) => out.push("**Deadline:** " + oneLine(d), ""));

    // Videos: the transcript is the content; a link is only kept when there is no text.
    const used = new Set();
    const noText = [];
    (page.videos || []).forEach((v) => {
      const id = videoId(v && v.url);
      const rec = id && transcripts ? transcripts[id] : null;
      if (!rec || !rec.text) { if (v && v.url) noText.push(v); return; }
      if (used.has(id)) return;
      used.add(id);
      out.push("#### Transcript" + (rec.source ? " (" + oneLine(rec.source) + ")" : ""), "");
      out.push(String(rec.text).trim(), "");
    });
    noText.forEach((v) => out.push("- Video (no transcript yet): " + v.url));
    if (noText.length) out.push("");

    // The resource itself is already the source link; list only other files.
    const files = (page.attachments || []).filter((a) => a && a.url && a.url !== page.source_url);
    files.forEach((a) => out.push("- File: [" + oneLine(a.name || "file") + "](" + a.url + ")"));
    if (files.length) out.push("");

    const checklist = assignmentChecklist(page);
    if (checklist) out.push(checklist);
    return out.join("\n").trim();
  }

  // The verb glossary in the Pearson pack repeats the course's own BTEC verbs
  // booklet when the crawl captured it; keep one copy (the course's).
  function dedupePack(pack, pages) {
    const glossaryAt = (pages || []).findIndex((p) => /Glossary of terms (used )?for internal(ly)? assess/i.test(p.markdown || ""));
    if (glossaryAt < 0) return pack;
    return pack.replace(/### Official command verbs[\s\S]*?(?=\n### )/,
      "### Official command verbs\nThe course's own copy of the Pearson verb glossary is §" + (glossaryAt + 1) +
      " below. Read criteria verbs literally against it.\n");
  }

  // Empty course-home shells carry no content; their URL goes to front-matter.
  const isEmptyHome = (p) => p && p.type === "course_home" && !stripVideoPlaceholders(p.markdown) &&
    !(p.videos || []).length && !(p.attachments || []).length && !(p.deadlines || []).length;

  function bundleMarkdown(crawl, opts) {
    opts = opts || {};
    const all = (crawl && crawl.pages) || [];
    const home = all.find((p) => p && p.type === "course_home");
    const pages = all.filter((p) => !isEmptyHome(p));
    const transcripts = opts.transcripts || {};
    const capturedAt = opts.capturedAt || new Date().toISOString();
    const title = oneLine((crawl && crawl.courseTitle) || "Course " + ((crawl && crawl.courseId) || ""));
    const used = pages.reduce((n, p) => n + (p.videos || []).filter((v) => transcripts[videoId(v && v.url)]).length, 0);
    const fmCrawl = Object.assign({}, crawl || {}, { pages, homeUrl: (crawl && crawl.homeUrl) || (home && home.source_url) || "" });

    const out = [frontMatter(fmCrawl, capturedAt, { transcripts: used }), ""];
    if (opts.pack && opts.pack.trim()) out.push("<!-- CONTEXT PACK -->", dedupePack(opts.pack.trim(), pages), "");
    out.push("# " + title, "");
    const target = criteriaTarget(pages);
    if (target) out.push(target, "");
    // Titles only: each section already carries its own source link.
    out.push("## Contents", "");
    pages.forEach((p, i) => {
      const tags = [];
      if ((p.videos || []).some((v) => transcripts[videoId(v && v.url)])) tags.push("transcript");
      if (/^PDF text \(/.test(p.markdown || "")) tags.push("PDF");
      if (looksLikeBrief(p)) tags.push("assignment brief");
      const unreadable = unreadableFile(p);
      if (unreadable) tags.push("not readable: " + unreadable);
      out.push((i + 1) + ". " + oneLine(p.title || "Untitled") + (tags.length ? " _(" + tags.join(", ") + ")_" : ""));
    });
    out.push("");
    pages.forEach((p, i) => out.push("---", "", pageSection(p, i, transcripts), ""));
    return out.join("\n").replace(/\n+$/, "") + "\n";
  }

  function courseVideoList(pages) {
    const seen = new Set();
    const rows = [];
    (pages || []).forEach((p) => {
      const name = oneLine(p.title || "video");
      (p.videos || []).forEach((v) => {
        if (!v || !v.url || seen.has(v.url)) return;
        seen.add(v.url);
        rows.push(name + " | " + (v.tag || "video") + " | " + v.url);
      });
    });
    return rows.length ? rows.join("\n") + "\n" : "";
  }

  function bundleStats(pages) {
    const stats = { pages: (pages || []).length, videos: 0, attachments: 0, deadlines: 0 };
    (pages || []).forEach((p) => {
      stats.videos += (p.videos || []).length;
      stats.attachments += (p.attachments || []).length;
      stats.deadlines += (p.deadlines || []).length;
    });
    return stats;
  }

  const api = { bundleMarkdown, courseVideoList, bundleStats, frontMatter, pageSection, packMarkdown, slug, courseCode, assignmentChecklist, parseCriteria, criteriaTarget, commandVerb, cleanPdfText };
  globalThis.HTBundle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
