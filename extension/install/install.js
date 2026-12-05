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

const extId = (chrome.runtime && chrome.runtime.id) || "<load unpacked first>";
$("extid").textContent = extId;
document.querySelectorAll(".extid").forEach((el) => (el.textContent = extId));

$("copyid").onclick = async () => {
  const ok = await copyText(extId);
  $("copyid").textContent = ok ? "Copied!" : "Copy failed — select it manually";
  setTimeout(() => ($("copyid").textContent = "Copy extension id"), 1500);
};

function download(file) {
  fetch(chrome.runtime.getURL("install/" + file))
    .then((r) => r.text())
    .then((text) => {
      const url = URL.createObjectURL(new Blob([text], { type: "application/octet-stream" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: file });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    })
    .catch((e) => showOut("Could not read the bundled installer: " + e.message));
}

$("win").onclick = () => download("install.ps1");
$("sh").onclick = () => download("install.sh");
$("unwin").onclick = () => download("uninstall.ps1");
$("unsh").onclick = () => download("uninstall.sh");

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
    const timer = setTimeout(() => finish("Helper did not answer within 10 s.\nCheck step 2 completed without errors, then try again.", false), 10000);
    port.onMessage.addListener((msg) => {
      clearTimeout(timer);
      if (msg && msg.ok) {
        finish("Connected to the transcript helper.\n" +
          "yt-dlp: " + (msg.ytdlp ? "yes" : "MISSING (pip install -U yt-dlp)") + "\n" +
          "Whisper: " + (msg.whisper ? "yes" : "MISSING (pip install openai-whisper)") + "\n" +
          "Model: " + (msg.model || "?"), true);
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
          "\n\nUsual causes:\n- installer not run yet, or run with a different extension id\n" +
          "- 'host.cmd' blocked by antivirus\n- Chrome needs a restart after install\n\n" +
          "Re-run step 2, then restart Chrome and click Check again.",
          false
        );
      }
    });
    port.postMessage({ id: 1, cmd: "ping" });
  } catch (e) {
    finish("Could not open native messaging: " + (e && e.message ? e.message : e), false);
  }
};
