# Uninstalls the CourseLens MCP bridge native messaging host.
# Removes the native messaging host registration and manifest.
param([switch]$Purge)

$name = "com.htu.bridge.mcp"
$here = $PSScriptRoot

Write-Host "Removing native messaging host registration (current user)"
foreach ($base in @("HKCU:\Software\Google\Chrome\NativeMessagingHosts", "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts", "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts", "HKCU:\Software\Chromium\NativeMessagingHosts", "HKCU:\Software\Mozilla\NativeMessagingHosts")) {
  $key = Join-Path $base $name
  if (Test-Path $key) { Remove-Item $key -Recurse -Force; Write-Host "  removed $key" }
}
$manifest = Join-Path $here "$name.json"
if (Test-Path $manifest) { Remove-Item $manifest -Force; Write-Host "  removed $manifest" }

Write-Host "Done. The MCP server (server.js) is not removed - delete it manually if unwanted."