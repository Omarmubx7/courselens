# Uninstalls the CourseLens transcript helper.
# Removes the native messaging host registration and manifest; optionally the
# Python packages and the Whisper model cache (-Purge).
param([switch]$Purge)

$name = "com.htu.bridge.transcriber"
$here = $PSScriptRoot

Write-Host "Removing native messaging host registration (current user)"
foreach ($base in @("HKCU:\Software\Google\Chrome\NativeMessagingHosts", "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts", "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts", "HKCU:\Software\Chromium\NativeMessagingHosts", "HKCU:\Software\Mozilla\NativeMessagingHosts")) {
  $key = Join-Path $base $name
  if (Test-Path $key) { Remove-Item $key -Recurse -Force; Write-Host "  removed $key" }
}
foreach ($file in @("$name.json", "$name.firefox.json")) {
  $manifest = Join-Path $here $file
  if (Test-Path $manifest) { Remove-Item $manifest -Force; Write-Host "  removed $manifest" }
}
$bin = Join-Path $here "bin"
if (Test-Path $bin) { Remove-Item $bin -Recurse -Force; Write-Host "  removed $bin" }
if (Test-Path (Join-Path $here "cache")) { Write-Host "  transcript cache kept at $here\cache (delete it yourself if unwanted)" }

if ($Purge) {
  $venv = Join-Path $here "venv"
  if (Test-Path $venv) { Remove-Item $venv -Recurse -Force; Write-Host "  removed $venv" }
  # Installs from before the private environment used the user's own Python.
  & python -m pip uninstall -y openai-whisper yt-dlp imageio-ffmpeg
  $model = Join-Path $env:USERPROFILE ".cache\whisper"
  if (Test-Path $model) { Remove-Item $model -Recurse -Force; Write-Host "  removed Whisper models ($model)" }
} else {
  Write-Host "Python packages and Whisper models kept. Re-run with -Purge to remove them too."
}
Write-Host "Done. The browser extension itself is removed from your browser's extensions page."
