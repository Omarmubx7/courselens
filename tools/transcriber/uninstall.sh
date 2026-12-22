#!/bin/sh
# Uninstalls the CourseLens transcript helper (host registration only).
# Pass --purge to also uninstall the Python packages and delete Whisper models.
set -eu

NAME="com.htu.bridge.transcriber"
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

for dir in \
  "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" \
  "$HOME/Library/Application Support/Chromium/NativeMessagingHosts" \
  "$HOME/.config/google-chrome/NativeMessagingHosts" \
  "$HOME/.config/chromium/NativeMessagingHosts" \
  "$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts" \
  "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts" \
  "$HOME/.config/BraveSoftware/Brave-Browser/NativeMessagingHosts" \
  "$HOME/.config/microsoft-edge/NativeMessagingHosts" \
  "$HOME/Library/Application Support/Mozilla/NativeMessagingHosts" \
  "$HOME/.mozilla/native-messaging-hosts"; do
  rm -f "$dir/$NAME.json" && echo "removed $dir/$NAME.json" || true
done
[ -f "$HERE/$NAME.json" ] && rm -f "$HERE/$NAME.json"
rm -rf "$HERE/bin"
echo "transcript cache kept at $HERE/cache (delete it yourself if unwanted)"

if [ "${1:-}" = "--purge" ]; then
  rm -rf "$HERE/venv"
  # Installs from before the private environment used the user's own Python.
  python3 -m pip uninstall -y openai-whisper yt-dlp imageio-ffmpeg 2>/dev/null || true
  rm -rf "$HOME/.cache/whisper"
  echo "Python packages and Whisper models removed."
fi
echo "Done. Remove the browser extension itself from your browser's extensions page."
