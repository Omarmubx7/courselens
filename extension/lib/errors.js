// Error catalog: turns raw exception text into what happened + what to do next.
// Used by popup (status line, crawl/transcript errors) and available to the service worker.
(function () {
  const RULES = [
    {
      match: /needs the updated helper/i,
      title: "Your video reader is out of date",
      fix: "Run the video reader setup again: videos uploaded to eLearning need the new version.",
    },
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
      match: /Allow Google Drive/,
      title: "Google Drive needs your permission",
      fix: "Press 'Allow Google Drive' in the popup, then read the course again. Still failing? Ask whoever posted the video to share it with 'anyone with the link'.",
    },
    {
      match: /private video|is private/i,
      title: "The video is private",
      fix: "Its owner has not shared it with you. Ask your lecturer to open the access, then press Get the missing videos.",
    },
    {
      match: /confirm you.?re not a bot|sign in to|login required|needs a sign-in|members.only|age.restricted/i,
      title: "The video site asked for a sign-in",
      fix: "Press Get the missing videos again later. If it keeps failing, the video is only for signed-in viewers: watch it on the course page.",
    },
    {
      match: /video (is )?unavailable|has been removed|video does not exist|HTTP Error 404/i,
      title: "The video was removed or unavailable",
      fix: "Open it on the course page. If it does not play there either, tell your lecturer the link is broken.",
    },
    {
      match: /shared as 'anyone with the link'/i,
      title: "The Google Drive video is not shared",
      fix: "Ask whoever posted it to share it with 'anyone with the link', then press Get the missing videos.",
    },
    {
      match: /download failed \(HTTP|not an eLearning|asked to sign in again|larger than \d+ MB/i,
      title: "The video file could not be fetched",
      fix: "Sign in to your eLearning site, check the file opens on the course page, then press Get the missing videos.",
    },
    {
      match: /^stalled|helper stopped answering/i,
      title: "The video reader stopped responding",
      fix: "Keep the computer awake and press Get the missing videos. It carries on from where it stopped.",
    },
    {
      match: /could not download audio/i,
      title: "Video audio could not be downloaded",
      fix: "Open the lecture on the course page and check the video still plays. Then run the video reader setup again (it updates the downloader) and press Get the missing videos.",
    },
    {
      match: /whisper|yt[_-]?dlp|torch|model/i,
      title: "Transcript helper is installed but broken",
      fix: "Open the video reader setup from the popup, press Check my installation, and run the setup file again. It repairs what is missing.",
    },
    {
      match: /empty transcript/i,
      title: "No speech was detected in this video",
      fix: "If the video is silent there is nothing to do. If people speak in it, watch it on the course page.",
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

  // Numbered steps for the popup, and what its one button does.
  const HOW = {
    "Your video reader is out of date": { action: "setup", steps: ["Press the button below.", "Open the file it downloads and wait until it says it is done.", "Come back here: the video starts by itself."] },
    "The video reader is set up for a different copy of CourseLens": { action: "setup", steps: ["Press the button below.", "Open the file it downloads and wait until it says it is done."] },
    "The video reader is not installed": { action: "setup", steps: ["Press the button below.", "Open the file it downloads and wait until it says it is done."] },
    "The video is private": { action: "retry", steps: ["Open the lecture and check that you can watch it.", "If you cannot, ask your lecturer to open the access.", "Then press Try again."] },
    "The video site asked for a sign-in": { action: "retry", steps: ["Wait a few minutes.", "Press Try again.", "Still failing? The video is for signed-in viewers only: watch it on the course page."] },
    "The video was removed or unavailable": { action: "retry", steps: ["Open the lecture and press play.", "If it does not play there either, tell your lecturer the link is broken.", "If it does play, press Try again."] },
    "Google Drive needs your permission": { action: null, steps: ["Press 'Allow Google Drive' in the popup.", "Then read the course again."] },
    "The Google Drive video is not shared": { action: "retry", steps: ["Ask whoever posted it to share it with 'anyone with the link'.", "Then press Try again."] },
    "The video file could not be fetched": { action: "retry", steps: ["Open your eLearning site and sign in.", "Check the file opens there.", "Press Try again."] },
    "The video reader stopped responding": { action: "retry", steps: ["Keep the computer awake and plugged in.", "Press Try again: it carries on from where it stopped."] },
    "Video audio could not be downloaded": { action: "setup", steps: ["Open the lecture and check the video still plays.", "Press the button below and run the file again: it updates the downloader.", "Come back here: the video starts by itself."] },
    "Transcript helper is installed but broken": { action: "setup", steps: ["Press the button below.", "Run the setup file again: it repairs what is missing."] },
    "No speech was detected in this video": { action: null, steps: ["Play the video: if it is silent, there is nothing to do.", "If people speak in it, watch it on the course page."] },
    "Your eLearning session expired while crawling": { action: "reload", steps: ["Sign in to your eLearning site again.", "Refresh the course page.", "Open CourseLens again."] },
    "Cannot reach your eLearning site": { action: "retry", steps: ["Check your internet or VPN.", "Make sure the site opens in a normal tab.", "Press Try again."] },
    "Unexpected error": { action: "reload", steps: ["Refresh the page (F5).", "Open CourseLens again and try once more.", "Still there? Press Feedback below and send it."] },
  };

  function messageOf(err) {
    if (!err) return "";
    if (typeof err === "string") return err;
    return String(err.message || err);
  }

  // Returns { title, fix, raw }. `title` says what broke, `fix` says how to recover.
  function explain(err) {
    const raw = messageOf(err).trim() || "unknown error";
    for (const rule of RULES) {
      if (rule.match.test(raw)) return Object.assign({ title: rule.title, fix: rule.fix, raw }, HOW[rule.title]);
    }
    return Object.assign({
      title: "Unexpected error",
      fix: "Reload the course page, then reload the extension at chrome://extensions and try again. If it repeats, copy this message into a bug report: " + raw,
      raw,
    }, HOW["Unexpected error"]);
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
