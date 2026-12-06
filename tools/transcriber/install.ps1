# One-click installer for the HTU Bridge transcript helper.
# What this does, top to bottom:
#   1. Checks Python 3 and pip are present.
#   2. pip installs yt-dlp and openai-whisper (plus PyTorch, a large download ~2 GB).
#   3. Checks for ffmpeg (needed by both tools); offers to install it via winget.
#   4. Registers the native messaging host for Chrome and Edge (current user, no admin).
#   5. Runs a self-test (imports + Whisper model check) so you know it works.
#
# Nothing here runs silently except steps you saw above; nothing touches your
# eLearning account, cookies or passwords. Uninstall: uninstall.ps1 in this folder.
#
#   .\install.ps1 -ExtensionId <32-char-id-from-chrome://extensions>
#
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-p]{32}$')]
  [string]$ExtensionId
)

$ErrorActionPreference = "Stop"
$here = $PSScriptRoot

function Step($n, $what) { Write-Host "`n[$n] $what" -ForegroundColor Cyan }
function Ok($m) { Write-Host "    OK  $m" -ForegroundColor Green }
function Warn($m) { Write-Host "    !!  $m" -ForegroundColor Yellow }
function Die($m) { Write-Host "`nFAILED: $m" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

Write-Host ""
Write-Host "HTU Bridge - transcript helper setup" -ForegroundColor White
Write-Host "This will install: yt-dlp, openai-whisper (+ PyTorch, ~2 GB), and register the native messaging host."
Write-Host "Nothing is sent anywhere. All tools run locally on your machine."

# --- 1. Python --------------------------------------------------------------
Step 1 "Looking for Python 3"
$python = $null
foreach ($cmd in @("python", "python3", "py")) {
  $c = Get-Command $cmd -ErrorAction SilentlyContinue
  if ($c) {
    $v = & $cmd -c "import sys;print('%d.%d' % sys.version_info[:2])" 2>$null
    if ($LASTEXITCODE -eq 0 -and [int]($v.Split('.')[0]) -ge 3 -and [int]($v.Split('.')[1]) -ge 9) {
      $python = $cmd; break
    }
  }
}
if (-not $python) { Die "Python 3.9+ not found. Install it from https://www.python.org/downloads/ (check 'Add python.exe to PATH'), then re-run this script." }
Ok "found: $python ($(& $python --version))"

# --- 2. pip packages ---------------------------------------------------------
Step 2 "Installing yt-dlp and openai-whisper (this downloads ~2 GB of packages the first time)"
& $python -m pip install --user --upgrade pip | Out-Null
& $python -m pip install --user yt-dlp openai-whisper
if ($LASTEXITCODE -ne 0) { Die "pip install failed. Check your network, then re-run." }
Ok "yt-dlp and openai-whisper installed"

# --- 3. ffmpeg ---------------------------------------------------------------
Step 3 "Checking ffmpeg"
$ff = Get-Command ffmpeg -ErrorAction SilentlyContinue
if ($ff) {
  Ok "ffmpeg found at $($ff.Source)"
} else {
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if ($winget) {
    Write-Host "    ffmpeg not found; installing via winget (Gyan.FFmpeg)..."
    & winget install --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
    $ff = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($ff) { Ok "ffmpeg installed" } else { Warn "ffmpeg still not on PATH. Whisper needs it; install from https://www.gyan.dev/ffmpeg/builds/ and re-run this script." }
  } else {
    Warn "ffmpeg not found and winget is unavailable. Install ffmpeg (https://www.gyan.dev/ffmpeg/builds/) and add it to PATH, or transcription will fail."
  }
}

# --- 4. Native messaging host -------------------------------------------------
Step 4 "Registering the native messaging host with Chrome and Edge (current user only)"
$name = "com.htu.bridge.transcriber"
$manifestPath = Join-Path $here "$name.json"
$hostPath = Join-Path $here "host.cmd"
if (-not (Test-Path $hostPath)) { Die "host.cmd not found next to install.ps1" }

$manifest = [ordered]@{
  name            = $name
  description     = "HTU Bridge local transcriber (yt-dlp + Whisper)"
  path            = $hostPath
  type            = "stdio"
  allowed_origins = @("chrome-extension://$ExtensionId/")
}
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
foreach ($base in @("HKCU:\Software\Google\Chrome\NativeMessagingHosts", "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts")) {
  $key = Join-Path $base $name
  New-Item -Path $key -Force | Out-Null
  Set-ItemProperty -Path $key -Name "(default)" -Value $manifestPath
  Ok "registered: $base"
}

# --- 5. Native host launcher --------------------------------------------------
Step 5 "Configuring the native host launcher"
# The helper runs as Chrome, not as this shell, so we pin the Python we just verified.
$launcher = "@echo off`r`nrem HTU Bridge transcript helper (generated)`r`n`"$python`" `"%~dp0host.py`"`r`n"
[System.IO.File]::WriteAllText($hostPath, $launcher, (New-Object System.Text.UTF8Encoding($false)))
Ok "host.cmd will use: $python"

# --- 6. Self-test -------------------------------------------------------------
Step 6 "Self-test"
$selftest = Join-Path $here "selftest.py"
& $python $selftest ping
if ($LASTEXITCODE -ne 0) { Warn "Self-test failed - see output above. The extension will still tell you what is missing." } else { Ok "native host is responding" }

Write-Host ""
Write-Host "Done. Now reload the extension at chrome://extensions (id $ExtensionId)." -ForegroundColor Green
Write-Host "First transcription downloads the Whisper 'small' model (~460 MB, one time)."
Write-Host "To remove everything later: powershell -ExecutionPolicy Bypass -File \"$here\uninstall.ps1\""
