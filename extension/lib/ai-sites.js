// The AI chats a student can pick, so "Open my AI" lands on the right site.
// Opening a site needs no permission; CourseLens never reads or writes there.
(function () {
  const SITES = [
    { id: "chatgpt", name: "ChatGPT", url: "https://chatgpt.com/" },
    { id: "claude", name: "Claude", url: "https://claude.ai/new" },
    { id: "gemini", name: "Gemini", url: "https://gemini.google.com/app" },
    { id: "copilot", name: "Copilot", url: "https://copilot.microsoft.com/" },
    { id: "deepseek", name: "DeepSeek", url: "https://chat.deepseek.com/" },
  ];
  const byId = (id) => SITES.find((s) => s.id === id) || null;
  // Students can pick several. Older profiles hold one id in `ai`.
  const chosen = (profile) => {
    const p = profile || {};
    return Array.isArray(p.ais) ? p.ais : p.ai ? [p.ai] : [];
  };
  const api = { SITES, byId, chosen };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.HTAiSites = api;
})();
