// The "Advanced" part of the settings list: installers, course codes, MCP bridge.
(function () {
  const $ = (id) => document.getElementById(id);
  const say = (text) => { $("out").hidden = false; $("out").textContent = text; };

  // Lecture video reader
  $("extid").textContent = HTHelper.extId || "(load the extension first)";
  [["win", "windows"], ["mac", "mac"], ["linux", "linux"]].forEach(([id, kind]) => {
    $(id).disabled = !HTHelper.validId;
    $(id).onclick = () => HTHelper.download(kind).then(() => say("Installer downloaded. Open it and let it finish."))
      .catch((e) => say("Could not prepare the installer: " + ((e && e.message) || e)));
  });
  $("check").onclick = async () => {
    say("Contacting the local helper…");
    await HTHelper.check();
    say(HTHelper.state.report);
  };
  [["manualWin", "install.ps1"], ["manualSh", "install.sh"], ["unwin", "uninstall.ps1"], ["unsh", "uninstall.sh"]].forEach(([id, file]) => {
    $(id).onclick = () => HTHelper.saveBundled(file).catch((e) => say("Could not read the bundled file: " + e.message));
  });
  $("copyid").onclick = async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(HTHelper.extId); } catch (e) { ok = false; }
    $("copyid").textContent = ok ? "Copied!" : "Copy failed, select it instead";
    setTimeout(() => { $("copyid").textContent = "Copy"; }, 1500);
  };

  // Course codes
  chrome.storage.sync.get("profile", (d) => {
    const p = (d && d.profile) || {};
    $("courses").value = p.courses || "";
    const names = p.courseNames || {};
    const rows = Object.keys(names).map((code) => names[code] + " (" + code + ")");
    $("auto").textContent = rows.length ? "Added by itself: " + rows.join(", ") : "";
  });
  $("saveCourses").onclick = () => chrome.storage.sync.get("profile", (d) => {
    const profile = Object.assign({}, d && d.profile, { courses: $("courses").value });
    chrome.storage.sync.set({ profile }, () => { $("ok").textContent = "Saved"; });
  });

  // MCP bridge
  const status = (text) => { $("status").textContent = text; };
  Promise.resolve(chrome.runtime.sendMessage({ action: "mcpPairingCheck" }))
    .then((res) => status(res && res.approved ? "MCP bridge: enabled (read-only, local)." : "MCP bridge: disabled."))
    .catch(() => status("MCP bridge: unknown state."));
  $("mcpEnable").onclick = async () => {
    status("Enabling MCP bridge...");
    try {
      const res = await chrome.runtime.sendMessage({ action: "mcpApprove" });
      if (res && res.error) throw new Error(res.error);
      status("MCP bridge enabled (read-only, local)." + (res && res.warning ? "\n" + res.warning : ""));
    } catch (e) {
      const ex = HTErrors.explain(e);
      status("Could not enable MCP bridge: " + ex.title + (ex.fix ? "\n" + ex.fix : ""));
    }
  };
  $("mcpDisable").onclick = async () => {
    try {
      await chrome.runtime.sendMessage({ action: "mcpRevoke" });
      status("MCP bridge disabled.");
    } catch (e) {
      status("Could not disable MCP bridge: " + ((e && e.message) || e));
    }
  };
})();
