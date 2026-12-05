#!/bin/sh
# Uninstalls the HTU Bridge transcript helper (host registration only).
# Pass --purge to also uninstall the Python packages and delete Whisper models.
set -eu

NAME="com.htu.bridge.transcriber"
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

for dir in \
  "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" \
  "$HOME/Library/Application Support/Chromium/NativeMessagingHosts" \
  "$HOME/.config/google-chrome/NativeMessagingHosts" \
  "$HOME/.config/chromium/NativeMessagingHosts"; do
  rm -f "$dir/$NAME.json" && echo "removed $dir/$NAME.json" || true
done
[ -f "$HERE/$NAME.json" ] && rm -f "$HERE/$NAME.json"
echo "transcript cache kept at $HERE/cache (delete it yourself if unwanted)"

if [ "${1:-}" = "--purge" ]; then
  python3 -m pip uninstall -y openai-whisper yt-dlp || true
  rm -rf "$HOME/.cache/whisper"
  echo "Python packages and Whisper models removed."
fi
echo "Done. Remove the browser extension itself from chrome://extensions."
