// Error catalog: turns raw exception text into what happened + what to do next.
// Used by popup (status line, crawl/transcript errors) and available to the service worker.
(function () {
  const RULES = [
    {
      match: /native messaging host is forbidden/i,
      title: "The video reader is set up for a different copy of CourseLens",
      fix: "Press 'Install the video reader…' here and open the file it downloads. Videos then start by themselves.",
    },
    {
      match: /native messaging|native application|native host|host has exited/i,
      title: "The video reader is not installed",
      fix: "Press 'Install the video reader…' here and open the file it downloads. Videos then start by themselves.",
    },
    {
      match: /whisper|yt[_-]?dlp|torch|model/i,
      title: "Transcript helper is installed but broken",
      fix: "Open 'Transcript helper setup…' in the popup → Check my installation. If Python/yt-dlp/whisper are missing, re-run install.ps1 (Windows) or install.sh (macOS/Linux); the installer repairs them.",
    },
    {
      match: /could not download audio/i,
      title: "Video audio could not be downloaded",
      fix: "Open the lecture in the course page and check the video still plays. Run the transcript helper setup again (it updates yt-dlp), then transcribe again. The video link stays in the bundle either way.",
    },
    {
      match: /empty transcript/i,
      title: "No speech was detected in this video",
      fix: "Nothing to transcribe for it; the link stays in the bundle. If it should have speech, check HTU_WHISPER_MODEL or try the video manually with tools/transcriber/selftest.py.",
    },
    {
      match: /session (has )?expired|sesskey/i,
      title: "Your eLearning session expired while crawling",
      fix: "Sign in at your eLearning site, open the course page, then press Re-crawl. Pages already captured are kept.",
    },
    {
      match: /HTTP (401|403)/i,
      title: "eLearning refused the request (HTTP 401/403)",
      fix: "Sign out and back in at your eLearning site, then retry. If it persists, your account may not have access to this course — contact your university IT.",
    },
    {
      match: /HTTP 404/,
      title: "Page not found (HTTP 404)",
      fix: "The course or page moved, or the activity is hidden from students. Reload the course page and retry; if it persists, tell your lecturer the activity link is broken.",
    },
    {
      match: /HTTP 5\d\d/,
      title: "eLearning returned a server error (HTTP 5xx)",
      fix: "The site is having trouble. Wait a few minutes and press Resume; if it keeps failing, it is on HTU's side — check with HTU IT.",
    },
    {
      match: /quota/i,
      title: "Chrome's local storage is full",
      fix: "Browser storage is full (crawls + transcripts share ~10 MB). Clear this extension's site data at chrome://extensions → CourseLens, or ask your helper to shrink tools/transcriber/cache, then retry. See docs/RISKS.md.",
    },
    {
      match: /failed to fetch|networkerror|network request failed|load failed|err[_ ]?internet|err[_ ]?connection|timed? ?out/i,
      title: "Cannot reach your eLearning site",
      fix: "Check your connection/VPN, make sure the site opens in a normal tab, then retry. If the site is down for everyone, wait for HTU to fix it.",
    },
    {
      match: /already running/i,
      title: "A crawl is already running",
      fix: "Wait for it to finish, or press Cancel first.",
    },
    {
      match: /not a course/i,
      title: "This is not a course page",
      fix: "Open a course home page (course/view.php?id=…) on your eLearning site, then try again.",
    },
  ];

  function messageOf(err) {
    if (!err) return "";
    if (typeof err === "string") return err;
    return String(err.message || err);
  }

  // Returns { title, fix, raw }. `title` says what broke, `fix` says how to recover.
  function explain(err) {
    const raw = messageOf(err).trim() || "unknown error";
    for (const rule of RULES) {
      if (rule.match.test(raw)) return { title: rule.title, fix: rule.fix, raw };
    }
    return {
      title: "Unexpected error",
      fix: "Reload the course page, then reload the extension at chrome://extensions and try again. If it repeats, copy this message into a bug report: " + raw,
      raw,
    };
  }

  // One-line rendering for the popup status bar.
  function line(err) {
    const e = explain(err);
    return e.title + " — " + e.fix;
  }

  const api = { explain, line, RULES };
  globalThis.HTErrors = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
