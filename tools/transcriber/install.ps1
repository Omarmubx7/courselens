# One-time installer for the HTU Bridge transcript helper.
#
#   .\install.ps1 -ExtensionId <32-char-id-from-chrome://extensions>
#
# Registers a native messaging host for Chrome (current user, no admin).
# The extension then asks this host for transcripts during a course crawl.

param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[a-p]{32}$')]
  [string]$ExtensionId
)

$ErrorActionPreference = "Stop"
$name = "com.htu.bridge.transcriber"
$hostPath = Join-Path $PSScriptRoot "host.cmd"
$manifestPath = Join-Path $PSScriptRoot "$name.json"

if (-not (Test-Path $hostPath)) { throw "host.cmd not found next to install.ps1" }

# Sanity check the local toolchain before registering anything.
$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) { throw "Python is not on PATH. Install Python 3, then re-run." }
$missing = @()
foreach ($mod in @("yt_dlp", "whisper")) {
  & python -c "import $mod" 2>$null
  if ($LASTEXITCODE -ne 0) { $missing += $mod }
}
if ($missing.Count) {
  Write-Host "Warning: missing python module(s): $($missing -join ', ')"
  Write-Host "  python -m pip install -r tools\transcripts\requirements.txt"
  Write-Host "  (Whisper needs ffmpeg on PATH too.)"
}

$manifest = [ordered]@{
  name            = $name
  description     = "HTU Bridge local transcriber (yt-dlp + Whisper)"
  path            = $hostPath
  type            = "stdio"
  allowed_origins = @("chrome-extension://$ExtensionId/")
}

# UTF-8 without BOM: Chrome rejects a BOM in the host manifest.
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))

$registryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$name"
New-Item -Path $registryPath -Force | Out-Null
Set-ItemProperty -Path $registryPath -Name "(default)" -Value $manifestPath

Write-Host "Registered $name"
Write-Host "  host:     $hostPath"
Write-Host "  manifest: $manifestPath"
Write-Host "  for:      chrome-extension://$ExtensionId/"
Write-Host ""
Write-Host "Reload the extension in chrome://extensions, then re-crawl a course."
Write-Host "First run downloads the Whisper model (cache in %USERPROFILE%\.cache\whisper)."
