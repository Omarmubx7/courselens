#!/bin/sh
# One-click installer for the CourseLens MCP bridge native messaging host (macOS / Linux).
# Registers the native messaging host so MCP clients can read crawled course data locally.
#
# Usage: ./install.sh <extension-id-from-chrome://extensions>
# Uninstall: ./uninstall.sh
set -eu

ID="${1:-}"
FIREFOX_ID="htu-bridge@htu-bridge"
if [ "$ID" != "$FIREFOX_ID" ]; then
  case "$ID" in
    *[!a-p]* | "") echo "usage: ./install.sh <32-char extension id from chrome://extensions, or $FIREFOX_ID for Firefox>"; exit 1 ;;
  esac
  [ ${#ID} -eq 32 ] || { echo "Extension id must be 32 chars, got '$ID'"; exit 1; }
fi

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

echo ""
echo "CourseLens - MCP bridge setup"
echo "Registers the native messaging host for local MCP access to crawled course data."

echo ""
echo "[1/2] Registering the native messaging host with your browser"
HOST_NAME="com.htu.bridge.mcp"
HOST_PATH="$HERE/host.sh"
chmod +x "$HERE/host.sh" "$HERE/host.py"
if [ "$ID" = "$FIREFOX_ID" ]; then ALLOW="\"allowed_extensions\": [\"$ID\"]"; else ALLOW="\"allowed_origins\": [\"chrome-extension://$ID/\"]"; fi
MANIFEST=$(printf '{\n  "name": "%s",\n  "description": "CourseLens MCP bridge (local read-only access to crawled course data)",\n  "path": "%s",\n  "type": "stdio",\n  %s\n}\n' "$HOST_NAME" "$HOST_PATH" "$ALLOW")

install_manifest() {
  dir="$1"
  if [ -d "$(dirname "$dir")" ]; then
    mkdir -p "$dir"
    printf '%s' "$MANIFEST" > "$dir/$HOST_NAME.json"
    echo "    OK  $dir/$HOST_NAME.json"
  fi
}
if [ "$ID" = "$FIREFOX_ID" ]; then
  if [ "$(uname)" = "Darwin" ]; then install_manifest "$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
  else install_manifest "$HOME/.mozilla/native-messaging-hosts"; fi
elif [ "$(uname)" = "Darwin" ]; then
  install_manifest "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
  install_manifest "$HOME/Library/Application Support/Chromium/NativeMessagingHosts"
else
  install_manifest "$HOME/.config/google-chrome/NativeMessagingHosts"
  install_manifest "$HOME/.config/chromium/NativeMessagingHosts"
fi

echo ""
echo "Done. Next steps:"
echo "  1. In the CourseLens extension, open Options and click 'Enable MCP Bridge' to approve pairing."
echo "  2. Configure your MCP client (Claude Desktop, Claude Code, OpenCode) to run:"
echo "     node $HERE/server.js"
echo "  3. Use MCP tools: list_courses, get_page, get_assignment_criteria, search_course"
echo ""
echo "To remove later: ./uninstall.sh"