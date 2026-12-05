const $ = (id) => document.getElementById(id);
const status = (t) => ($("s").textContent = t);

async function loadPack(path) {
  try { const r = await fetch(chrome.runtime.getURL(path)); return r.ok ? await r.text() : ""; } catch (e) { return ""; }
}
function section(title, lines) {
  if (!lines.length) return "";
  return "\n## " + title + "\n" + lines.map((l) => "- " + l).join("\n") + "\n";
}
async function build(page, withPack) {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  let fm = "---\ntype: " + page.type + "\n";
  if (page.course) fm += "course: " + JSON.stringify(page.course) + "\n";
  if (page.section) fm += "section: " + JSON.stringify(page.section) + "\n";
  fm += "source_url: " + page.source_url + "\ncaptured_at: " + page.captured_at + "\n---\n";
  let out = fm;
  if (withPack) {
    const base = await Promise.all(["packs/htu-core.md", "packs/pearson-criteria.md"].map(loadPack));
    const codes = (profile.courses || "").split(",").map((c) => c.trim().toLowerCase()).filter(Boolean);
    const course = await Promise.all(codes.map((c) => loadPack("packs/courses/" + c + ".md")));
    out += "\n<!-- CONTEXT PACK -->\n" + base.join("\n\n") + "\n\n" + course.join("\n\n") +
      "\n\n## Student profile\n- Major: " + (profile.major || "n/a") + "\n- Courses: " + (profile.courses || "n/a") +
      "\n- Language: " + (profile.language || "English") + "\n";
  }
  out += "\n<!-- CONTENT -->\n# " + page.title + "\n\n" + page.markdown + "\n";
  out += section("Deadlines", page.deadlines || []);
  out += section("Videos", (page.videos || []).map((v) => "[" + v.tag + "](" + v.url + ")"));
  out += section("Attachments", (page.attachments || []).map((a) => "[" + a.name + "](" + a.url + ")"));
  return out + "\n";
}

// A PDF opened from a resource has no content script; export what we can instead of failing.
function pdfPage(tab) {
  const name = decodeURIComponent((tab.url.split("/").pop() || "PDF resource").split("?")[0]);
  return {
    type: "resource",
    title: name,
    course: "",
    section: "",
    source_url: tab.url,
    captured_at: new Date().toISOString(),
    markdown: "> PDF resource. Open the link to read it; the extension does not extract PDF text yet.\n\n[Open PDF](" + tab.url + ")",
    videos: [],
    attachments: [{ name, url: tab.url }],
    deadlines: [],
  };
}

async function getPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let page = null;
  try { page = await chrome.tabs.sendMessage(tab.id, { action: "extract" }); } catch (e) { page = null; }
  if (page && !page.error) return page;
  if (tab.url && /pluginfile\.php|\.pdf($|\?)/i.test(tab.url)) return pdfPage(tab);
  throw new Error(page && page.error ? page.error : "No response. Reload the page.");
}

const run = (fn) => async () => {
  try { const md = await build(await getPage(), $("pack").checked); await fn(md); }
  catch (e) { status("Error: " + e.message); }
};

$("copy").onclick = run(async (md) => {
  await navigator.clipboard.writeText(md);
  status("Copied (" + md.length + " chars)");
});
$("dl").onclick = run(async (md) => {
  const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
  Object.assign(document.createElement("a"), { href: url, download: "htu-page.md" }).click();
  status("Downloaded");
});
$("vid").onclick = async () => {
  try {
    const page = await getPage();
    if (!page.videos || !page.videos.length) return status("No videos on this page");
    const url = URL.createObjectURL(new Blob([videoListText(page)], { type: "text/plain" }));
    Object.assign(document.createElement("a"), { href: url, download: "found_videos.txt" }).click();
    status("Video list: " + page.videos.length + " link(s)");
  } catch (e) { status("Error: " + e.message); }
};
$("opt").onclick = () => chrome.runtime.openOptionsPage();
