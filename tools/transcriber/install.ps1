# One-click installer for the CourseLens transcript helper.
# What this does, top to bottom:
#   1. Finds Python 3; installs it with winget (current user) if it is missing.
#   2. Makes a private Python environment (venv\ next to this file) and installs
#      yt-dlp and openai-whisper (plus PyTorch, ~200 MB) into it.
#   3. Checks for ffmpeg (needed by both tools); gets a small one if missing.
#   4. Registers the native messaging host for Chrome and Edge (current user, no admin).
#   5. Runs a self-test (imports + Whisper model check) so you know it works.
#
# Every step is printed as it runs; nothing touches your
# eLearning account, cookies or passwords. Uninstall: uninstall.ps1 in this folder.
#
#   .\install.ps1 -ExtensionId <32-char-id-from-chrome://extensions>
#
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^([a-p]{32}|htu-bridge@htu-bridge)$')]
  [string]$ExtensionId
)

$ErrorActionPreference = "Stop"
$here = $PSScriptRoot

function Step($n, $what) { Write-Host "`n[$n] $what" -ForegroundColor Cyan }
function Ok($m) { Write-Host "    OK  $m" -ForegroundColor Green }
function Warn($m) { Write-Host "    !!  $m" -ForegroundColor Yellow }
function Die($m) { Write-Host "`nFAILED: $m" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

Write-Host ""
Write-Host "CourseLens - transcript helper setup" -ForegroundColor White
Write-Host "This will install: yt-dlp, openai-whisper (+ PyTorch, ~200 MB), and register the native messaging host."
Write-Host "Nothing is sent anywhere. All tools run locally on your machine."

# --- 1. Python --------------------------------------------------------------
Step 1 "Looking for Python 3"
# The Microsoft Store "python" stub prints to stderr, which "Stop" would turn
# into a crash, so errors are ignored while probing.
function Find-Python {
  $ErrorActionPreference = "SilentlyContinue"
  $local = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Programs\Python\Python3*\python.exe") | ForEach-Object { $_.FullName }
  foreach ($cmd in (@("python", "python3", "py") + @($local))) {
    if (-not $cmd -or -not (Get-Command $cmd)) { continue }
    $v = & $cmd -c "import sys;print('%d.%d' % sys.version_info[:2])" 2>$null
    if ($LASTEXITCODE -eq 0 -and $v -match '^3\.(\d+)' -and [int]$Matches[1] -ge 9) { return $cmd }
  }
}
$python = Find-Python
if (-not $python -and (Get-Command winget -ErrorAction SilentlyContinue)) {
  Write-Host "    Python not found; installing it via winget (current user)..."
  & winget install -e --id Python.Python.3.12 --scope user --silent --accept-source-agreements --accept-package-agreements
  $python = Find-Python
}
if (-not $python) { Die "Python 3.9+ not found. Install it from https://www.python.org/downloads/ (check 'Add python.exe to PATH'), then re-run this script." }
# Pin the absolute interpreter: the browser starts the helper with its own PATH,
# which may not see the same "python" (or may hit the Microsoft Store alias).
$pythonExe = (& $python -c "import sys;print(sys.executable)").Trim()
if (-not (Test-Path $pythonExe)) { $pythonExe = (Get-Command $python).Source }
Ok "found: $pythonExe ($(& $python --version))"

# --- 2. pip packages ---------------------------------------------------------
Step 2 "Installing yt-dlp and openai-whisper (~200 MB the first time)"
# A private environment keeps these apart from the rest of the computer's Python.
# A half-made one, or one left behind by a Python upgrade, is built again.
$venv = Join-Path $here "venv"
$venvPy = Join-Path $venv "Scripts\python.exe"
function Test-Pip($exe) {
  $ErrorActionPreference = "SilentlyContinue"
  if (-not (Test-Path $exe)) { return $false }
  & $exe -m pip --version 2>$null | Out-Null
  return $LASTEXITCODE -eq 0
}
if (-not (Test-Pip $venvPy)) { & $pythonExe -m venv --clear $venv }
# If Windows will not make one, install for the current user as earlier versions did.
$scope = @("--user")
if (Test-Pip $venvPy) {
  $python = $venvPy
  $scope = @()
} else {
  Warn "Could not create a private Python environment; installing for your user instead."
}
function Install-Main {
  & $python -m pip install @scope --upgrade pip | Out-Null
  & $python -m pip install @scope --upgrade yt-dlp
  if ($LASTEXITCODE -ne 0) { return }
  & $python -m pip install @scope openai-whisper
}
Install-Main
# Windows path-length limits can stop PyTorch inside this folder: use the old place.
if ($LASTEXITCODE -ne 0 -and -not $scope) {
  Warn "Install into the private environment failed; trying your user folder instead."
  $python = $pythonExe
  $scope = @("--user")
  Install-Main
}
if ($LASTEXITCODE -ne 0) { Die "pip install failed. Check your network, then re-run." }
$pythonExe = (& $python -c "import sys;print(sys.executable)").Trim()
Ok "yt-dlp and openai-whisper installed"

# --- 2a. faster speech engine (optional) --------------------------------------
# Same Whisper models, quicker on a normal processor and about half the memory.
# Without it the helper uses openai-whisper, installed above.
# av 19 broke faster-whisper's file reading, so it is held below that.
& $python -m pip install @scope faster-whisper "av<19"
if ($LASTEXITCODE -ne 0) { Warn "Faster speech engine not installed (videos still work, only slower)." }
else { Ok "faster speech engine installed" }

# --- 2b. picture reader (optional) -------------------------------------------
# EasyOCR (Arabic + English) and PyMuPDF read pictures and scanned PDF pages.
# Keep the PyTorch Whisper already uses: a newer torchvision would pull a new torch.
Step "2b" "Installing the picture reader (EasyOCR + PyMuPDF, optional, ~150 MB)"
# Importing torch can fail on a PC (missing Visual C++ runtime, a broken copy). Windows
# PowerShell turns that Python traceback into a fatal error under "Stop", so look at it
# with errors relaxed and treat any failure as "no torch version to keep".
$torchVer = ""
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
  $probe = & $python -c "import torch; print(torch.__version__.split('+')[0])" 2>&1
  if ($LASTEXITCODE -eq 0) {
    $m = [regex]::Match(($probe | Out-String), '^\s*(\d+(\.\d+)+)')
    if ($m.Success) { $torchVer = $m.Groups[1].Value }
  }
} catch { $torchVer = "" }
$ErrorActionPreference = $prevEap
if (-not $torchVer) { Warn "PyTorch could not be loaded on this PC. Videos still work with the faster engine. If they do not, install the Microsoft Visual C++ Redistributable (https://aka.ms/vs/17/release/vc_redist.x64.exe) and re-run this setup." }
$cons = Join-Path $env:TEMP "courselens-torch.txt"
if ($torchVer) { "torch==$torchVer" | Set-Content -Encoding ascii $cons } else { "" | Set-Content -Encoding ascii $cons }
& $python -m pip install @scope easyocr pymupdf -c $cons
if ($LASTEXITCODE -ne 0) { Warn "Picture reader not installed (videos still work). Re-run this setup later to add it." }
else { Ok "picture reader installed (its Arabic/English models download on first use, ~100 MB)" }

# --- 3. ffmpeg ---------------------------------------------------------------
# A small ffmpeg (~40 MB) comes as a Python package; copy it under the plain
# name Whisper and yt-dlp look for. host.py adds this folder to its PATH.
Step 3 "Checking ffmpeg"
$ff = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($ff) {
  Ok "ffmpeg found at $($ff.Source)"
} else {
  & $python -m pip install @scope imageio-ffmpeg
  if ($LASTEXITCODE -ne 0) { Die "ffmpeg could not be downloaded. Check your network, then re-run." }
  $bin = Join-Path $here "bin"
  New-Item -ItemType Directory -Force -Path $bin | Out-Null
  & $python -c "import imageio_ffmpeg,shutil,sys; shutil.copyfile(imageio_ffmpeg.get_ffmpeg_exe(), sys.argv[1])" (Join-Path $bin "ffmpeg.exe")
  if ($LASTEXITCODE -ne 0) { Die "ffmpeg could not be set up. Re-run this installer." }
  Ok "ffmpeg ready"
}

# --- 4. Native messaging host -------------------------------------------------
Step 4 "Registering the native messaging host with your browser (current user only)"
$name = "com.htu.bridge.transcriber"
$manifestPath = Join-Path $here "$name.json"
$hostPath = Join-Path $here "host.cmd"
if (-not (Test-Path $hostPath)) { Die "host.cmd not found next to install.ps1" }

$manifest = [ordered]@{
  name            = $name
  description     = "CourseLens local transcriber (yt-dlp + Whisper)"
  path            = $hostPath
  type            = "stdio"
}
# Firefox names the add-on by its fixed id; Chrome-family browsers by origin.
$isFirefox = $ExtensionId -like "*@*"
if ($isFirefox) {
  $manifest.allowed_extensions = @($ExtensionId)
  $manifestPath = Join-Path $here "$name.firefox.json"
  $bases = @("HKCU:\Software\Mozilla\NativeMessagingHosts")
} else {
  # Keep the copies allowed before (a store install and a local one, or Chrome and Edge).
  $allowed = @()
  if (Test-Path $manifestPath) {
    try { $allowed = @((Get-Content $manifestPath -Raw | ConvertFrom-Json).allowed_origins) } catch { $allowed = @() }
  }
  $allowed = @($allowed + "chrome-extension://$ExtensionId/" | Where-Object { $_ -match '^chrome-extension://[a-p]{32}/$' } | Select-Object -Unique)
  $manifest.allowed_origins = $allowed
  $bases = @("HKCU:\Software\Google\Chrome\NativeMessagingHosts", "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts", "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts", "HKCU:\Software\Chromium\NativeMessagingHosts")
}
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
foreach ($base in $bases) {
  $key = Join-Path $base $name
  New-Item -Path $key -Force | Out-Null
  Set-ItemProperty -Path $key -Name "(default)" -Value $manifestPath
  Ok "registered: $base"
}

# --- 5. Native host launcher --------------------------------------------------
Step 5 "Configuring the native host launcher"
# The helper runs as Chrome, not as this shell, so we pin the Python we just verified.
# The browser may not see the same PATH as this window, so carry ffmpeg's folder too.
$ffDir = ""
$ffNow = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($ffNow) { $ffDir = Split-Path $ffNow.Source }
$pathLine = if ($ffDir) { "set `"PATH=$ffDir;%PATH%`"`r`n" } else { "" }
$launcher = "@echo off`r`nrem CourseLens transcript helper (generated)`r`n$pathLine`"$pythonExe`" `"%~dp0host.py`"`r`n"
[System.IO.File]::WriteAllText($hostPath, $launcher, (New-Object System.Text.UTF8Encoding($false)))
Ok "host.cmd will use: $pythonExe"

# --- 6. Self-test -------------------------------------------------------------
Step 6 "Self-test"
$selftest = Join-Path $here "selftest.py"
& $python $selftest ping
if ($LASTEXITCODE -ne 0) { Warn "Self-test failed - see output above. The extension will still tell you what is missing." } else { Ok "native host is responding" }

Write-Host ""
Write-Host "Done. The CourseLens setup tab will say Ready, and transcripts start by themselves." -ForegroundColor Green
Write-Host "First transcription downloads the speech model, one time (~460 MB; ~1.6 GB on strong computers)."
Write-Host "To remove everything later: powershell -ExecutionPolicy Bypass -File \"$here\uninstall.ps1\""
