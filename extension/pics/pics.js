// Saves a course's picture-only slide pages (and picture files) as images in one .zip.
// Runs in its own tab: the popup closes too easily for a job this long.
// Uses the student's own session (same as the course reader); nothing is uploaded anywhere.
(function () {
  const $ = (id) => document.getElementById(id);
  const BATCH = 10;
  const MAX_IMAGES = 400, MAX_PER_PDF = 150, SCALE = 1.6;
  const courseId = new URLSearchParams(location.search).get("course") || "";
  let zipBytes = null, zipName = "picture-pages.zip";

  const say = (t) => { $("now").textContent = t; };
  const bar = (pct) => { $("fill").style.width = pct + "%"; $("bar").setAttribute("aria-valuenow", String(Math.round(pct))); };
  const safe = (s) => String(s || "file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "file";
  const pad = (n, w) => String(n).padStart(w, "0");

  function save() {
    const url = URL.createObjectURL(new Blob([zipBytes], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url; a.download = zipName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function bytesOf(url) {
    const res = await fetch(url, { credentials: "include" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    if (/text\/html/i.test(res.headers.get("content-type") || "")) throw new Error("signed out: open eLearning, sign in, then try again");
    return new Uint8Array(await res.arrayBuffer());
  }

  const toPng = (canvas) => new Promise((ok, no) => canvas.toBlob((b) => (b ? b.arrayBuffer().then((x) => ok(new Uint8Array(x))) : no(new Error("could not make the picture"))), "image/png"));

  async function run() {
    if (!courseId) return say("Open this from the CourseLens popup while on a course.");
    const crawl = await chrome.runtime.sendMessage({ action: "crawlGet", courseId });
    const jobs = crawl && crawl.pages ? HTOcr.collect(crawl.pages) : [];
    if (!jobs.length) { bar(100); return say("This course has no picture-only pages. Nothing to save."); }
    const lib = globalThis.pdfjsLib;
    if (lib) lib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("vendor/pdfjs/pdf.worker.min.mjs");
    const entries = [];
    let notes = [];
    for (let j = 0; j < jobs.length && entries.length < MAX_IMAGES; j++) {
      const job = jobs[j];
      // Named after the section title in the course text, so the AI can match picture to section.
      const label = safe(job.title || job.name);
      say("Reading " + (job.title || job.name) + "…");
      bar((j / jobs.length) * 100);
      try {
        const data = await bytesOf(job.url);
        if (job.kind === "image") {
          const ext = (/\.(png|jpe?g|gif|bmp|webp)$/i.exec(job.url) || [".png"])[0];
          entries.push({ name: label + ext.toLowerCase(), data, label });
          continue;
        }
        const doc = await lib.getDocument({ data, isEvalSupported: false }).promise;
        const wanted = (job.pages && job.pages.length ? job.pages : Array.from({ length: doc.numPages }, (_, i) => i + 1))
          .filter((n) => n >= 1 && n <= doc.numPages).slice(0, MAX_PER_PDF);
        for (let k = 0; k < wanted.length && entries.length < MAX_IMAGES; k++) {
          const page = await doc.getPage(wanted[k]);
          const viewport = page.getViewport({ scale: SCALE });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          entries.push({ name: label + " - page " + pad(wanted[k], 3) + ".png", data: await toPng(canvas), label, pageNo: wanted[k] });
          say(safe(job.title || job.name) + ": page " + wanted[k] + " (" + (k + 1) + " of " + wanted.length + ")");
          bar(((j + (k + 1) / wanted.length) / jobs.length) * 100);
          page.cleanup();
        }
        doc.destroy();
      } catch (e) {
        notes.push((job.title || job.name) + ": " + ((e && e.message) || e));
      }
    }
    if (!entries.length) { bar(100); return say("Nothing could be saved. " + notes.join("; ")); }
    // AI chats take a few images per message: put them in folders of 10 to attach one at a time.
    const pics = entries.slice();
    const total = Math.ceil(pics.length / BATCH);
    const files = pics.map((e, i) => ({ name: "batch " + pad(Math.floor(i / BATCH) + 1, 2) + " of " + pad(total, 2) + "/" + e.name, data: e.data }));
    entries.length = 0;
    files.forEach((f) => entries.push(f));
    entries.push({ name: "HOW-TO.txt", data: new TextEncoder().encode(
      "CourseLens: picture pages\r\n\r\n" +
      "1. Paste the course text into your AI chat first (Copy course for AI).\r\n" +
      "2. Then attach the pictures from 'batch 01', then 'batch 02', and so on (one batch per message).\r\n" +
      "3. Each file is named '<section title> - page NNN': it is that page of that section's PDF in the course text.\r\n" +
      "4. Say: \"These are the picture-only slides of the course, in order. Go through them one by one: what it shows, how to read it, what I must remember.\"\r\n") });
    if (notes.length) entries.push({ name: "NOT-SAVED.txt", data: new TextEncoder().encode("These could not be saved:\n" + notes.join("\n") + "\n") });
    zipBytes = HTZip.build(entries);
    zipName = safe(crawl.courseTitle || "course") + "-picture-pages.zip";
    bar(100);
    say("Saved " + entries.filter((e) => /\.(png|jpe?g|gif|bmp|webp)$/.test(e.name)).length + " pictures to " + zipName + ". Attach them to your AI chat with the course text." + (notes.length ? " (" + notes.length + " file(s) failed: see NOT-SAVED.txt)" : ""));
    $("again").hidden = false;
    save();
  }

  $("again").onclick = save;
  run().catch((e) => say("Something went wrong: " + ((e && e.message) || e)));
})();
