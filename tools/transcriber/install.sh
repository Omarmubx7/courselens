#!/bin/sh
# One-click installer for the HTU Bridge transcript helper (macOS / Linux).
# What this does, top to bottom:
#   1. Checks python3 and pip are present.
#   2. pip installs yt-dlp and openai-whisper (plus PyTorch, a large download ~2 GB).
#   3. Checks for ffmpeg (needed by both tools).
#   4. Registers the native messaging host for Chrome and Chromium (per-user, no sudo).
#   5. Runs a self-test so you know it works.
#
# Usage:  ./install.sh <extension-id-from-chrome://extensions>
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
echo "HTU Bridge - transcript helper setup"
echo "Installs: yt-dlp, openai-whisper (+ PyTorch, ~2 GB). Nothing leaves your machine."

echo ""
echo "[1/5] Looking for python3"
if ! command -v python3 >/dev/null 2>&1; then
  echo "FAILED: python3 not found. Install it (brew install python / apt install python3) and re-run."
  exit 1
fi
echo "    OK  $(python3 --version)"

echo ""
echo "[2/5] Installing yt-dlp and openai-whisper (~2 GB the first time)"
python3 -m pip install --user --upgrade pip
python3 -m pip install --user yt-dlp openai-whisper

echo ""
echo "[3/5] Checking ffmpeg"
if command -v ffmpeg >/dev/null 2>&1; then
  echo "    OK  $(command -v ffmpeg)"
else
  echo "    !!  ffmpeg not found."
  if [ "$(uname)" = "Darwin" ] && command -v brew >/dev/null 2>&1; then
    echo "        installing with Homebrew..."
    brew install ffmpeg || echo "        FAILED - install ffmpeg manually, then re-run."
  else
    echo "        Install ffmpeg (apt install ffmpeg / brew install ffmpeg), then re-run."
  fi
fi

echo ""
echo "[4/5] Registering the native messaging host"
HOST_NAME="com.htu.bridge.transcriber"
HOST_PATH="$HERE/host.sh"
chmod +x "$HERE/host.sh" "$HERE/host.py"
if [ "$ID" = "$FIREFOX_ID" ]; then
  MANIFEST=$(printf '{\n  "name": "%s",\n  "description": "HTU Bridge local transcriber (yt-dlp + Whisper)",\n  "path": "%s",\n  "type": "stdio",\n  "allowed_extensions": ["%s"]\n}\n' "$HOST_NAME" "$HOST_PATH" "$ID")
else
  MANIFEST=$(printf '{\n  "name": "%s",\n  "description": "HTU Bridge local transcriber (yt-dlp + Whisper)",\n  "path": "%s",\n  "type": "stdio",\n  "allowed_origins": ["chrome-extension://%s/"]\n}\n' "$HOST_NAME" "$HOST_PATH" "$ID")
fi

install_manifest() {
  dir="$1"
  if [ -d "$(dirname "$dir")" ]; then
    mkdir -p "$dir"
    printf '%s' "$MANIFEST" > "$dir/$HOST_NAME.json"
    echo "    OK  $dir/$HOST_NAME.json"
  fi
}
if [ "$ID" = "$FIREFOX_ID" ]; then
  if [ "$(uname)" = "Darwin" ]; then
    install_manifest "$HOME/Library/Application Support/Mozilla/NativeMessagingHosts"
  else
    install_manifest "$HOME/.mozilla/native-messaging-hosts"
  fi
elif [ "$(uname)" = "Darwin" ]; then
  install_manifest "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
  install_manifest "$HOME/Library/Application Support/Chromium/NativeMessagingHosts"
  install_manifest "$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"
  install_manifest "$HOME/Library/Application Support/Microsoft Edge/NativeMessagingHosts"
else
  install_manifest "$HOME/.config/google-chrome/NativeMessagingHosts"
  install_manifest "$HOME/.config/chromium/NativeMessagingHosts"
  install_manifest "$HOME/.config/BraveSoftware/Brave-Browser/NativeMessagingHosts"
  install_manifest "$HOME/.config/microsoft-edge/NativeMessagingHosts"
fi

echo ""
echo "[5/5] Self-test"
python3 "$HERE/selftest.py" ping || echo "    Self-test failed - the extension will tell you what is missing."

echo ""
echo "Done. Now reload the extension at chrome://extensions (id $ID)."
echo "First transcription downloads the Whisper 'small' model (~460 MB, one time)."
echo "To remove everything later: ./uninstall.sh"
