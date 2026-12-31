// The lecture-video helper: download its installer, and find out if it runs.
(function () {
  const HOST = "com.htu.bridge.transcriber";
  const extId = (chrome.runtime && chrome.runtime.id) || "";
  const isFirefox = extId.includes("@");
  const validId = /^([a-p]{32}|htu-bridge@htu-bridge)$/.test(extId);
  const platform = navigator.platform || "";
  const os = /Win/i.test(platform) ? "windows" : /Mac/i.test(platform) ? "mac" : "linux";
  const fileFor = {
    windows: "CourseLens-Transcript-Helper-Installer.cmd",
    mac: "CourseLens-Transcript-Helper-Installer.command",
    linux: "CourseLens-Transcript-Helper-Installer.sh",
  };

  // The helper version this extension needs (host.py HELPER_VERSION).
  const REQUIRED = 11;

  const listeners = [];
  // status: checking | missing | outdated (an older helper answers) |
  // waiting (installer downloaded) | ready
  const state = { status: "checking", report: "" };
  function set(status) {
    if (state.status === status) return;
    state.status = status;
    listeners.forEach((fn) => fn(status));
  }

  // One ping to the helper. Resolves { ready, text }; never rejects.
  function ping() {
    return new Promise((resolve) => {
      let done = false;
      const finish = (ready, text, outdated) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ ready, text, outdated: !!outdated });
      };
      // Loading Whisper for the first time can take a while on a slow laptop.
      const timer = setTimeout(() => finish(false, "The helper did not answer within 60 seconds. Run the installer again, then check again."), 60000);
      try {
        const port = chrome.runtime.connectNative(HOST);
        port.onMessage.addListener((msg) => {
          if (msg && msg.ok) {
            const outdated = !(Number(msg.version) >= REQUIRED);
            try { chrome.storage.local.set({ readerNewer: Number(msg.version) > REQUIRED }); } catch (e) { /* no storage in tests */ }
            finish(!!(msg.ytdlp && msg.whisper) && !outdated, "Connected to the transcript helper.\n" +
              "Version: " + (outdated ? "OLD (run the installer again)" : msg.version) + "\n" +
              "yt-dlp: " + (msg.ytdlp ? "yes" : "MISSING (run the installer again)") + "\n" +
              "Whisper: " + (msg.whisper ? "yes" : "MISSING (run the installer again)") + "\n" +
              "Picture reader: " + (msg.ocr ? "yes" : "no") + "\n" +
              "Model: " + (msg.model || "?"), outdated);
          } else {
            finish(false, "Helper answered with an error: " + JSON.stringify(msg));
          }
          try { port.disconnect(); } catch (e) { /* already gone */ }
        });
        port.onDisconnect.addListener((p) => {
          // Firefox reports the reason on the port; Chrome uses lastError.
          const err = (p && p.error) || chrome.runtime.lastError;
          finish(false, (isFirefox ? "Firefox" : "Your browser") + " could not start the helper:\n" +
            (err && err.message ? err.message : "no reason given") +
            "\n\nIt must be set up once for each browser. Install it from this page in " + (isFirefox ? "Firefox" : "this browser") +
            " and wait until the installer says \"Setup complete\".");
        });
        port.postMessage({ id: 1, cmd: "ping" });
      } catch (e) {
        finish(false, "Could not open native messaging: " + (e && e.message ? e.message : e));
      }
    });
  }

  let pinging = null;
  let waiting = false;
  async function check() {
    if (!pinging) pinging = ping().finally(() => { pinging = null; });
    const r = await pinging;
    state.report = r.text;
    const wasReady = state.status === "ready";
    set(r.ready ? "ready" : waiting ? "waiting" : r.outdated ? "outdated" : "missing");
    try { chrome.storage.local.set({ helperOutdated: !r.ready && r.outdated }); } catch (e) { /* no storage in tests */ }
    // First time it works (or works again after an update): transcribe and
    // read every captured course, no re-crawl needed.
    if (r.ready && !wasReady) {
      Promise.resolve(chrome.runtime.sendMessage({ action: "transcribeAll" })).catch(() => { /* the next capture does it */ });
    }
    return r.ready;
  }

  // After a download: look every 5 s until the installer has finished.
  async function watch() {
    if (waiting) return;
    waiting = true;
    state.wasOutdated = state.status === "outdated";
    set("waiting");
    const until = Date.now() + 2 * 60 * 60 * 1000;
    while (!(await check()) && Date.now() < until) await new Promise((r) => setTimeout(r, 5000));
    waiting = false;
    if (state.status === "waiting") set(state.wasOutdated ? "outdated" : "missing");
  }

  function saveBlob(filename, content) {
    const url = URL.createObjectURL(new Blob([content], { type: "application/octet-stream" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function bundled(name) {
    const res = await fetch(chrome.runtime.getURL("install/" + name));
    if (!res.ok) throw new Error(name + " is missing (HTTP " + res.status + ")");
    return res.text();
  }
  async function saveBundled(name) { saveBlob(name, await bundled(name)); }

  // Every file the installer writes and runs, readable before anything happens.
  async function sources(kind) {
    const names = (kind || os) === "windows"
      ? ["install.ps1", "host.cmd", "host.py", "selftest.py", "uninstall.ps1"]
      : ["install.sh", "host.sh", "host.py", "selftest.py", "uninstall.sh"];
    return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await bundled(n)])));
  }

  // Builds the installer for this extension on this computer and saves it.
  async function download(kind) {
    kind = kind || os;
    const files = await sources(kind);
    saveBlob(fileFor[kind], kind === "windows"
      ? HTUInstallers.makeWindowsInstaller(files, extId)
      : HTUInstallers.makeUnixInstaller(files, extId, kind === "mac"));
    watch();
  }

  globalThis.HTHelper = {
    state, check, download, sources, saveBundled, extId, validId, isFirefox, os, fileName: fileFor[os], REQUIRED,
    onChange: (fn) => listeners.push(fn),
  };
})();
