// Builds self-contained installers with the current extension ID embedded.
// Nothing about the user's machine is sent anywhere; generation happens locally.
(function () {
  const ID_RE = /^([a-p]{32}|htu-bridge@htu-bridge)$/;

  function bytesToBase64(text) {
    const bytes = new TextEncoder().encode(String(text));
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64Lines(value, width) {
    return (value.match(new RegExp(".{1," + (width || 96) + "}", "g")) || [""]).join("\n");
  }

  function windowsSetupScript(files, extensionId) {
    const entries = Object.keys(files).sort().map((name) =>
      "  '" + name + "' = '" + bytesToBase64(files[name]) + "'"
    );
    return [
      "$ErrorActionPreference = \"Stop\"",
      "$dir = Join-Path $env:LOCALAPPDATA \"HTU Bridge\\Transcript Helper\"",
      "New-Item -ItemType Directory -Force -Path $dir | Out-Null",
      "$files = @{",
      ...entries,
      "}",
      "foreach ($name in $files.Keys) {",
      "  $target = Join-Path $dir $name",
      "  [IO.File]::WriteAllBytes($target, [Convert]::FromBase64String($files[$name]))",
      "}",
      "Write-Host \"Installing HTU Bridge transcript helper...\"",
      "& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'install.ps1') -ExtensionId '" + extensionId + "'",
      "exit $LASTEXITCODE",
      "",
    ].join("\n");
  }

  function makeWindowsInstaller(files, extensionId) {
    if (!ID_RE.test(extensionId || "")) throw new Error("Invalid extension id");
    const setup = windowsSetupScript(files, extensionId);
    const encoded = base64Lines(bytesToBase64(setup), 96);
    return [
      "@echo off",
      "setlocal",
      'set "SETUP=%TEMP%\\htu-bridge-setup-%RANDOM%.ps1"',
      'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$s = Get-Content -Raw -LiteralPath \'%~f0\'; $m = [regex]::Match($s, \'(?s)###HTU_PAYLOAD###\\r?\\n(.*?)\\r?\\n###HTU_END###\'); [IO.File]::WriteAllText($env:SETUP, [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($m.Groups[1].Value -replace \'\\s\', \'\'))))"',
      "if errorlevel 1 (",
      "  echo Could not prepare the installer.",
      "  pause",
      "  exit /b 1",
      ")",
      'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SETUP%"',
      "set RC=%ERRORLEVEL%",
      'del "%SETUP%" >NUL 2>&1',
      "echo.",
      "if %RC%==0 (",
      "  echo Setup complete. Reload HTU Bridge at chrome://extensions if Chrome asks.",
      ") else (",
      "  echo Setup failed. Read the messages above, then run this file again.",
      ")",
      "pause",
      "exit /b %RC%",
      "###HTU_PAYLOAD###",
      encoded,
      "###HTU_END###",
      "",
    ].join("\r\n");
  }

  function makeUnixInstaller(files, extensionId, mac) {
    if (!ID_RE.test(extensionId || "")) throw new Error("Invalid extension id");
    const dir = mac
      ? '$HOME/Library/Application Support/HTU Bridge/Transcriber'
      : '$HOME/.local/share/htu-bridge/transcriber';
    const pythonFiles = Object.keys(files).sort()
      .map((name) => "    " + JSON.stringify(name) + ': """' + bytesToBase64(files[name]) + '""",')
      .join("\n");
    return [
      "#!/bin/sh",
      "set -eu",
      'DIR="' + dir + '"',
      'mkdir -p "$DIR"',
      'if ! command -v python3 >/dev/null 2>&1; then',
      '  echo "Python 3 is required. Install it, then run this installer again."',
      '  exit 1',
      'fi',
      "python3 - \"$DIR\" <<'PY'",
      "import base64",
      "import pathlib",
      "import sys",
      "root = pathlib.Path(sys.argv[1])",
      "files = {",
      pythonFiles,
      "}",
      "for name, payload in files.items():",
      "    (root / name).write_bytes(base64.b64decode(payload))",
      "PY",
      'chmod 700 "$DIR/host.sh" "$DIR/host.py" "$DIR/install.sh"',
      'echo "Installing HTU Bridge transcript helper..."',
      'sh "$DIR/install.sh" "' + extensionId + '"',
      mac ? "read -r -p 'Press Return to close...' _ || true" : "",
      "",
    ].filter((line) => line !== "").join("\n");
  }

  const api = { makeWindowsInstaller, makeUnixInstaller, bytesToBase64 };
  globalThis.HTUInstallers = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
