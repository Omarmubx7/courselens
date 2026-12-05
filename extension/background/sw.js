// Service worker. Phase 3 adds the crawl queue here (sequential, >=1.5s delay, user-initiated).
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get("profile", (d) => {
    if (!d.profile) chrome.storage.sync.set({ profile: { major: "", courses: "", language: "English" } });
  });
});
