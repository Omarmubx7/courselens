// Store screenshots only: fake chrome.* so the real popup renders offline,
// then show the real button texts for the state named in the page hash.
window.chrome = {
  runtime: { sendMessage: async () => ({}), getURL: (p) => p, onMessage: { addListener() {} }, openOptionsPage() {} },
  tabs: { query: async () => [{ id: 1, url: "https://elearning.htu.edu.jo/course/view.php?id=1", title: "Course" }], create() {}, sendMessage: async () => ({}) },
  storage: {
    local: { get: (k, cb) => { cb && cb({}); return Promise.resolve({}); }, set: async () => {} },
    sync: { get: (k, cb) => { cb && cb({}); return Promise.resolve({}); } },
    onChanged: { addListener() {} },
  },
};
const STATES = {
  course: { title: "Course ready", sub: "Data Structures · 42 pages, 31 transcripts, 3 PDFs, 1 assignment brief.", go: "Copy course for AI", show: ["save", "plan"], plan: "Copy semester plan for AI (4 courses)" },
  running: { title: "Capturing course… 64%", sub: "Page 27 of 42, about 1 min left. You can close this popup; it keeps going.", go: "Copy course for AI", show: [], plan: "", bar: 64, busy: true },
  plan: { title: "Course ready", sub: "Databases · 38 pages, 24 transcripts, 2 assignment briefs.", go: "Copy course for AI", show: ["save", "plan"], plan: "Copy semester plan for AI (4 courses)" },
};
window.addEventListener("load", () => setTimeout(() => {
  const s = STATES[location.hash.slice(1)];
  if (!s) return;
  const $ = (id) => document.getElementById(id);
  $("heroTitle").textContent = s.title;
  $("heroSub").textContent = s.sub;
  $("go").textContent = s.go;
  $("go").disabled = !!s.busy;
  ["save", "txgo", "plan"].forEach((id) => ($(id).style.display = s.show.includes(id) ? "" : "none"));
  $("plan").textContent = s.plan;
  $("heroBar").style.display = s.bar ? "block" : "none";
  if (s.bar) $("heroFill").style.width = s.bar + "%";
  $("s").textContent = "";
  // Pictures show the generic Moodle case: hide the HTU-only extras.
  for (const id of ["teamscard", "pack"]) { const el = $(id); const box = id === "pack" ? el.closest("label") : el; if (box) box.style.display = "none"; }
  const ctx = document.querySelector("#hero h1, .hero h1, #heroLabel"); if (ctx && /HTU/.test(ctx.textContent)) ctx.textContent = "You are on eLearning";
}, 300));
