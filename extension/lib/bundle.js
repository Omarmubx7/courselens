// Builds one Markdown bundle from a crawled course ({ courseId, courseTitle, pages[] }).
// Also merges every page's videos into a found_videos.txt-compatible list.
(function () {
  const oneLine = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();

  function frontMatter(crawl, capturedAt) {
    return [
      "---",
      "type: course_bundle",
      "course: " + JSON.stringify(oneLine(crawl.courseTitle || "Course " + (crawl.courseId || ""))),
      "course_id: " + String(crawl.courseId == null ? "" : crawl.courseId),
      "source_url: " + (crawl.homeUrl || ""),
      "captured_at: " + capturedAt,
      "pages: " + ((crawl.pages || []).length),
      "---",
    ].join("\n");
  }

  function pageSection(page, index) {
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
    return out.join("\n").trim();
  }

  function bundleMarkdown(crawl, opts) {
    opts = opts || {};
    const pages = (crawl && crawl.pages) || [];
    const capturedAt = opts.capturedAt || new Date().toISOString();
    const title = oneLine((crawl && crawl.courseTitle) || "Course " + ((crawl && crawl.courseId) || ""));

    const out = [frontMatter(crawl || {}, capturedAt), ""];
    if (opts.pack && opts.pack.trim()) out.push("<!-- CONTEXT PACK -->", opts.pack.trim(), "");
    out.push("# " + title, "");
    out.push("## Contents", "");
    pages.forEach((p, i) => {
      out.push((i + 1) + ". " + oneLine(p.title || "Untitled") + (p.source_url ? " — " + p.source_url : ""));
    });
    out.push("");
    pages.forEach((p, i) => out.push("---", "", pageSection(p, i), ""));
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

  const api = { bundleMarkdown, courseVideoList, bundleStats, frontMatter, pageSection };
  globalThis.HTBundle = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
