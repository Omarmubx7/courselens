# One-click installer for the CourseLens MCP bridge native messaging host.
# What this does, top to bottom:
#   1. Registers the native messaging host for Chrome and Edge (current user, no admin).
#  Nothing else is installed - no Python packages, no downloads. The MCP server
#  (server.js) is run by the user (or by their MCP client like Claude Desktop).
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
function Die($m) { Write-Host "`nFAILED: $m" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

Write-Host ""
Write-Host "CourseLens - MCP bridge setup" -ForegroundColor White
Write-Host "Registers the native messaging host so MCP clients (Claude Desktop, Claude Code, OpenCode)"
Write-Host "can read your crawled HTU course data locally. Nothing is uploaded anywhere."
Write-Host ""

# --- 1. Native messaging host ------------------------------------------------
Step 1 "Registering the native messaging host with Chrome and Edge (current user only)"
$name = "com.htu.bridge.mcp"
$manifestPath = Join-Path $here "$name.json"
$hostPath = Join-Path $here "host.cmd"
if (-not (Test-Path $hostPath)) { Die "host.cmd not found next to install.ps1" }

$manifest = [ordered]@{
  name            = $name
  description     = "CourseLens MCP bridge (local read-only access to crawled course data)"
  path            = $hostPath
  type            = "stdio"
}
# Firefox names the add-on by its fixed id; Chrome-family browsers by origin.
if ($ExtensionId -like "*@*") {
  $manifest.allowed_extensions = @($ExtensionId)
  $manifestPath = Join-Path (Split-Path $manifestPath) "$name.firefox.json"
  $bases = @("HKCU:\Software\Mozilla\NativeMessagingHosts")
} else {
  $manifest.allowed_origins = @("chrome-extension://$ExtensionId/")
  $bases = @("HKCU:\Software\Google\Chrome\NativeMessagingHosts", "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts", "HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts", "HKCU:\Software\Chromium\NativeMessagingHosts")
}
[System.IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
foreach ($base in $bases) {
  $key = Join-Path $base $name
  New-Item -Path $key -Force | Out-Null
  Set-ItemProperty -Path $key -Name "(default)" -Value $manifestPath
  Ok "registered: $base"
}

Write-Host ""
Write-Host "Done. Next steps:" -ForegroundColor Green
Write-Host "  1. In the CourseLens extension, open Options and click 'Enable MCP Bridge' to approve pairing."
Write-Host "  2. Configure your MCP client (Claude Desktop, Claude Code, OpenCode) to run:"
Write-Host "     node $here/server.js"
Write-Host "  3. Use MCP tools: list_courses, get_page, get_assignment_criteria, search_course"
Write-Host ""
Write-Host "To remove later: powershell -ExecutionPolicy Bypass -File \"$here\uninstall.ps1\""