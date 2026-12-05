const f = ["major", "courses", "language"];

function render(profile) {
  f.forEach((k) => { if (profile[k]) document.getElementById(k).value = profile[k]; });
  // Courses the extension picked up from the pages the student opened.
  const names = profile.courseNames || {};
  const rows = Object.keys(names).map((code) => names[code] + " (" + code + ")");
  document.getElementById("auto").textContent = rows.length ? "Auto-added: " + rows.join(", ") : "";
}

chrome.storage.sync.get("profile", ({ profile = {} }) => render(profile));

document.getElementById("save").onclick = () => {
  // Merge: never drop courseNames (or future fields) that auto-fill added.
  chrome.storage.sync.get("profile", ({ profile = {} }) => {
    f.forEach((k) => (profile[k] = document.getElementById(k).value));
    chrome.storage.sync.set({ profile }, () => (document.getElementById("ok").textContent = "Saved"));
  });
};
