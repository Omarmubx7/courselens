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
    const me = "## Student profile\n- Major: " + (profile.major || "n/a") +
      "\n- Courses: " + (profile.courses || "n/a") +
      "\n- Language: " + (profile.language || "English");
    return (body ? body + "\n\n" : "") + me;
  }

  // Same rule as lib/transcripts.js; kept local so this file loads standalone.
  function videoId(url) {
    if (globalThis.HTTranscripts) return globalThis.HTTranscripts.idFromUrl(url);
    const m = /(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/i.exec(String(url || ""));
    return m ? m[1] : "";
  }

  // Extract Pearson-style Pass/Merit/Distinction criteria from an assignment page.
  // Looks for lines/cells matching P\d+, M\d+, D\d+ patterns in the markdown.
  function assignmentChecklist(page) {
    if (!page || page.type !== "assignment") return "";
    const md = page.markdown || "";
    if (!/(pass|merit|distinction|criteria|\bP\d|\bM\d|\bD\d)/i.test(md)) return "";

    const criteria = { P: [], M: [], D: [] };
    const criRe = /\b([PMD])(\d+)[:\s.)\]]+([^\n|]{5,120})/g;
    let m;
    while ((m = criRe.exec(md)) !== null) {
      const grade = m[1];
      const num = Number(m[2]);
      const text = m[3].replace(/\s+/g, " ").trim();
      if (text && criteria[grade] && !criteria[grade].some((c) => c.num === num)) {
        criteria[grade].push({ num, text });
      }
    }
    const all = [
      ...criteria.P.sort((a, b) => a.num - b.num).map((c) => ({ label: "P" + c.num, text: c.text })),
      ...criteria.M.sort((a, b) => a.num - b.num).map((c) => ({ label: "M" + c.num, text: c.text })),
      ...criteria.D.sort((a, b) => a.num - b.num).map((c) => ({ label: "D" + c.num, text: c.text })),
    ];
    if (!all.length) return "";
    const out = ["### Pass/Merit/Distinction Checklist", ""];
    all.forEach((c) => { out.push("- [ ] **" + c.label + "**: " + c.text); });
    out.push("");
    return out.join("\n");
  }

  function pageSection(page, index, transcripts) {
    const out = ["## " + (index + 1) + ". " + oneLine(page.title || "Untitled"), ""];
    const meta = [];
    if (page.type) meta.push("- Type: " + page.type);
    if (page.section) meta.push("- Section: " + oneLine(page.section));
    if (page.source_url) meta.push("- Source: " + page.source_url);
    if (page.captured_at) meta.push("- Captured: " + page.captured_at);
    if (meta.length) out.push(meta.join("\n"), "");

    if (page.markdown && page.markdown.trim()) out.push(page.markdown.trim(), "");

    (page.deadlines || []).forEach((d) => out.push("**Deadline:** " + oneLine(d), ""));
    (page.videos || []).forEach((v) => out.push("- Video (" + (v.tag || "embed") + "): " + v.url));
    if ((page.videos || []).length) out.push("");
    (page.attachments || []).forEach((a) => out.push("- Attachment: [" + oneLine(a.name || "file") + "](" + a.url + ")"));
    if ((page.attachments || []).length) out.push("");

    const checklist = assignmentChecklist(page);
    if (checklist) out.push(checklist);

    const used = new Set();
    (page.videos || []).forEach((v) => {
      const id = videoId(v && v.url);
      const rec = id && transcripts ? transcripts[id] : null;
      if (!rec || !rec.text || used.has(id)) return;
      used.add(id);
      out.push("#### Transcript — " + oneLine(page.title || "video"), "");
      if (rec.source) out.push("_Source: " + oneLine(rec.source) + "_", "");
      out.push(String(rec.text).trim(), "");
    });
    return out.join("\n").trim();
  }

  function bundleMarkdown(crawl, opts) {
    opts = opts || {};
    const pages = (crawl && crawl.pages) || [];
    const transcripts = opts.transcripts || {};
    const capturedAt = opts.capturedAt || new Date().toISOString();
    const title = oneLine((crawl && crawl.courseTitle) || "Course " + ((crawl && crawl.courseId) || ""));
    const used = pages.reduce((n, p) => n + (p.videos || []).filter((v) => transcripts[videoId(v && v.url)]).length, 0);

    const out = [frontMatter(crawl || {}, capturedAt, { transcripts: used }), ""];
    if (opts.pack && opts.pack.trim()) out.push("<!-- CONTEXT PACK -->", opts.pack.trim(), "");
    out.push("# " + title, "");
    out.push("## Contents", "");
    pages.forEach((p, i) => {
      out.push((i + 1) + ". " + oneLine(p.title || "Untitled") + (p.source_url ? " — " + p.source_url : ""));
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

  const api = { bundleMarkdown, courseVideoList, bundleStats, frontMatter, pageSection, packMarkdown, slug, courseCode, assignmentChecklist };
  globalThis.HTBundle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
