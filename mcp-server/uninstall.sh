#!/bin/sh
# Uninstalls the HTU Bridge MCP bridge native messaging host (host registration only).
set -eu

NAME="com.htu.bridge.mcp"
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

for dir in \
  "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" \
  "$HOME/Library/Application Support/Chromium/NativeMessagingHosts" \
  "$HOME/.config/google-chrome/NativeMessagingHosts" \
  "$HOME/.config/chromium/NativeMessagingHosts"   "$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"   "$HOME/.mozilla/native-messaging-hosts"; do
  rm -f "$dir/$NAME.json" && echo "removed $dir/$NAME.json" || true
done
[ -f "$HERE/$NAME.json" ] && rm -f "$HERE/$NAME.json"
echo "Done. The MCP server (server.js) is not removed - delete it manually if unwanted."