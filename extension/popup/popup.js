const $ = (id) => document.getElementById(id);
const status = (t) => ($("s").textContent = t);

async function loadPack(path) {
  try { const r = await fetch(chrome.runtime.getURL(path)); return r.ok ? await r.text() : ""; } catch (e) { return ""; }
}
async function build(page, withPack) {
  const { profile = {} } = await chrome.storage.sync.get("profile");
  let out = "---\ntype: " + page.type + "\nsource_url: " + page.source_url + "\ncaptured_at: " + page.captured_at + "\n---\n";
  if (withPack) {
    const base = await Promise.all(["packs/htu-core.md", "packs/pearson-criteria.md"].map(loadPack));
    const codes = (profile.courses || "").split(",").map((c) => c.trim().toLowerCase()).filter(Boolean);
    const course = await Promise.all(codes.map((c) => loadPack("packs/courses/" + c + ".md")));
    out += "\n<!-- CONTEXT PACK -->\n" + base.join("\n\n") + "\n\n" + course.join("\n\n") +
      "\n\n## Student profile\n- Major: " + (profile.major || "n/a") + "\n- Courses: " + (profile.courses || "n/a") +
      "\n- Language: " + (profile.language || "English") + "\n";
  }
  const vids = (page.videos || []).length
    ? "\n\n## Videos on this page\n" + page.videos.map((v) => "- " + v.url).join("\n") + "\n"
    : "";
  return out + "\n<!-- CONTENT -->\n# " + page.title + "\n\n" + page.markdown + vids + "\n";
}
async function getPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const page = await chrome.tabs.sendMessage(tab.id, { action: "extract" });
  if (!page || page.error) throw new Error(page ? page.error : "No response. Reload the page.");
  return page;
}
$("copy").onclick = async () => {
  try { const md = await build(await getPage(), $("pack").checked); await navigator.clipboard.writeText(md); status("Copied (" + md.length + " chars)"); }
  catch (e) { status("Error: " + e.message); }
};
$("dl").onclick = async () => {
  try {
    const md = await build(await getPage(), $("pack").checked);
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    Object.assign(document.createElement("a"), { href: url, download: "htu-page.md" }).click();
    status("Downloaded");
  } catch (e) { status("Error: " + e.message); }
};
$("opt").onclick = () => chrome.runtime.openOptionsPage();
