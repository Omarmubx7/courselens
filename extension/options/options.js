const f = ["major", "courses", "language"];
chrome.storage.sync.get("profile", ({ profile = {} }) => f.forEach((k) => { if (profile[k]) document.getElementById(k).value = profile[k]; }));
document.getElementById("save").onclick = () => {
  const profile = {}; f.forEach((k) => (profile[k] = document.getElementById(k).value));
  chrome.storage.sync.set({ profile }, () => (document.getElementById("ok").textContent = "Saved"));
};
