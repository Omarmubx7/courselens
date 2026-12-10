// Wires the transcript-helper install page. Kept dependency-free on purpose.
const $ = (id) => document.getElementById(id);

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (e) {
    const ta = document.createElement("textarea");
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
    ta.remove();
    return ok;
  }
}

const extId = (chrome.runtime && chrome.runtime.id) || "";
const extIdLooksValid = /^([a-p]{32}|htu-bridge@htu-bridge)$/.test(extId);
$("extid").textContent = extId || "<load unpacked first>";
document.querySelectorAll(".extid").forEach((el) => (el.textContent = extId || "<id>"));

if (!extIdLooksValid) {
  ["win", "mac", "linux"].forEach((id) => { $(id).disabled = true; });
  $("choiceHint").textContent = "Load the extension unpacked before using one-click setup.";
}

const platform = navigator.platform || "";
const isWindows = /Win/i.test(platform);
const isMac = /Mac/i.test(platform);
$("choiceHint").textContent = isWindows
  ? "Recommended for this computer: Windows (.cmd)."
  : isMac ? "Recommended for this computer: macOS (.command)." : "Recommended for this computer: Linux (.sh).";

$("copyid").onclick = async () => {
  const ok = await copyText(extId);
  $("copyid").textContent = ok ? "Copied!" : "Copy failed — select it manually";
  setTimeout(() => ($("copyid").textContent = "Copy"), 1500);
};

function downloadBlob(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type: type || "application/octet-stream" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function downloadFile(url, file) {
  fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.blob();
    })
    .then((blob) => {
      const url2 = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), { href: url2, download: file });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url2), 5000);
    })
    .catch((e) => showOut("Could not read the bundled installer: " + e.message));
}

function download(file) {
  downloadFile(chrome.runtime.getURL("install/" + file), file);
}

$("manualWin").onclick = () => download("install.ps1");
$("manualSh").onclick = () => download("install.sh");
$("unwin").onclick = () => download("uninstall.ps1");
$("unsh").onclick = () => download("uninstall.sh");

async function bundledFiles(names) {
  const entries = await Promise.all(names.map(async (name) => {
    const res = await fetch(chrome.runtime.getURL("install/" + name));
    if (!res.ok) throw new Error(name + " is missing (HTTP " + res.status + ")");
    return [name, await res.text()];
  }));
  return Object.fromEntries(entries);
}

async function makeOneClick(kind) {
  if (!extIdLooksValid) return;
  const isWindows = kind === "windows";
  const names = isWindows
    ? ["install.ps1", "host.cmd", "host.py", "selftest.py", "uninstall.ps1"]
    : ["install.sh", "host.sh", "host.py", "selftest.py", "uninstall.sh"];
  const button = isWindows ? $("win") : (kind === "mac" ? $("mac") : $("linux"));
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Preparing…";
  try {
    const files = await bundledFiles(names);
    if (kind === "windows") {
      downloadBlob("HTU-Bridge-Transcript-Helper-Installer.cmd", HTUInstallers.makeWindowsInstaller(files, extId), "application/octet-stream");
    } else if (kind === "mac") {
      downloadBlob("HTU-Bridge-Transcript-Helper-Installer.command", HTUInstallers.makeUnixInstaller(files, extId, true), "application/x-sh");
    } else {
      downloadBlob("HTU-Bridge-Transcript-Helper-Installer.sh", HTUInstallers.makeUnixInstaller(files, extId, false), "application/x-sh");
    }
    showOut("Installer downloaded. Open it, allow it to run, then click Check my installation here.");
  } catch (e) {
    showOut("Could not prepare the one-click installer: " + (e && e.message ? e.message : e));
  } finally {
    button.disabled = !extIdLooksValid;
    button.textContent = label;
  }
}

$("win").onclick = () => makeOneClick("windows");
$("mac").onclick = () => makeOneClick("mac");
$("linux").onclick = () => makeOneClick("linux");

function showOut(text) {
  const out = $("out");
  out.style.display = "block";
  out.textContent = text;
}

$("check").onclick = () => {
  showOut("Contacting the local helper…");
  let done = false;
  const finish = (msg, ok) => {
    if (done) return;
    done = true;
    showOut(msg);
    $("check").style.background = ok ? "#15803d" : "#b91c1c";
  };
  try {
    const port = chrome.runtime.connectNative("com.htu.bridge.transcriber");
    const timer = setTimeout(() => finish("Helper did not answer within 10 s.\nRun the downloaded installer again, then restart Chrome and click Check again.", false), 10000);
    port.onMessage.addListener((msg) => {
      clearTimeout(timer);
      if (msg && msg.ok) {
        const ready = msg.ytdlp && msg.whisper;
        const report = "Connected to the transcript helper.\n" +
          "yt-dlp: " + (msg.ytdlp ? "yes" : "MISSING (pip install -U yt-dlp)") + "\n" +
          "Whisper: " + (msg.whisper ? "yes" : "MISSING (pip install openai-whisper)") + "\n" +
          "Model: " + (msg.model || "?");
        finish(report, ready);
        // Helper works: transcribe every captured course now, no re-crawl needed.
        if (ready) {
          chrome.runtime.sendMessage({ action: "transcribeAll" }).then((r) => {
            const n = (r && r.queued) || [];
            showOut(report + "\n\n" + (n.length
              ? "Transcribing videos now for: " + n.join(", ") + ".\nWatch progress on the HTU Bridge icon; the course bundle updates by itself."
              : "All captured courses already have their transcripts. New courses are transcribed automatically after capture."));
          }).catch(() => {});
        }
      } else {
        finish("Helper answered with an error: " + JSON.stringify(msg), false);
      }
      try { port.disconnect(); } catch (e) { /* already gone */ }
    });
    port.onDisconnect.addListener(() => {
      const err = chrome.runtime.lastError;
      if (!done) {
        clearTimeout(timer);
        finish(
          "Chrome could not start the helper:\n" + (err && err.message ? err.message : "unknown error") +
          "\n\nRun the downloaded installer again. If it reports success, restart Chrome completely and check again.",
          false
        );
      }
    });
    port.postMessage({ id: 1, cmd: "ping" });
  } catch (e) {
    finish("Could not open native messaging: " + (e && e.message ? e.message : e), false);
  }
};
