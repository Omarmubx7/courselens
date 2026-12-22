#!/bin/sh
# One-click installer for the CourseLens transcript helper (macOS / Linux).
# What this does, top to bottom:
#   1. Checks python3 is present.
#   2. Makes a private Python environment (venv/ next to this file) and installs
#      yt-dlp and openai-whisper (plus PyTorch, ~200 MB) into it. The system Python
#      is left alone, so Linux and Homebrew "externally-managed-environment" does not apply.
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
echo "CourseLens - transcript helper setup"
echo "Installs: yt-dlp, openai-whisper (+ PyTorch, ~200 MB). Nothing leaves your machine."

echo ""
echo "[1/5] Looking for python3"
if ! command -v python3 >/dev/null 2>&1; then
  echo "FAILED: python3 not found. Install it (brew install python / apt install python3) and re-run."
  exit 1
fi
echo "    OK  $(python3 --version)"

echo ""
echo "[2/5] Installing yt-dlp and openai-whisper (~200 MB the first time)"
VENV="$HERE/venv"
PY="$VENV/bin/python"
# A half-made environment, or one left behind by a Python upgrade, has no
# working pip: build it again.
if ! "$PY" -m pip --version >/dev/null 2>&1; then
  if ! python3 -m venv --clear "$VENV" || ! "$PY" -m pip --version >/dev/null 2>&1; then
    rm -rf "$VENV"
    echo "FAILED: could not create a private Python environment."
    echo "On Debian or Ubuntu run: sudo apt install python3-venv   then run this installer again."
    exit 1
  fi
fi
"$PY" -m pip install --upgrade pip
# On Linux the normal PyTorch also brings ~2 GB of graphics-card files that this
# helper never uses; take the processor-only build unless one is installed.
if [ "$(uname)" = "Linux" ] && ! "$PY" -c "import torch" >/dev/null 2>&1; then
  "$PY" -m pip install torch --index-url https://download.pytorch.org/whl/cpu
fi
"$PY" -m pip install --upgrade yt-dlp
"$PY" -m pip install openai-whisper
# host.sh uses the private environment only once the required packages are in it.
touch "$VENV/.ready"
# Optional: same Whisper models, faster and lighter. openai-whisper stays as the fallback.
# av 19 broke faster-whisper's file reading, so it is held below that.
"$PY" -m pip install faster-whisper "av<19" || echo "  Faster speech engine not installed (videos still work, only slower)."

# Picture reader (optional): EasyOCR (Arabic + English) + PyMuPDF. Pin the torch
# Whisper uses so torchvision cannot pull a new (and on Linux ~2 GB) one.
echo "    Installing the picture reader (EasyOCR + PyMuPDF, optional, ~150 MB)"
TORCH_VER="$("$PY" -c "import torch; print(torch.__version__.split('+')[0])" 2>/dev/null || true)"
CONS="$(mktemp)"
[ -n "$TORCH_VER" ] && echo "torch==$TORCH_VER" > "$CONS"
EXTRA=""
if [ "$(uname)" = "Linux" ]; then EXTRA="--extra-index-url https://download.pytorch.org/whl/cpu"; fi
if "$PY" -m pip install easyocr pymupdf -c "$CONS" $EXTRA; then
  echo "    OK  picture reader installed (models download on first use, ~100 MB)"
else
  echo "    !!  picture reader not installed (videos still work); re-run this script later to add it"
fi
rm -f "$CONS"

echo ""
echo "[3/5] Checking ffmpeg"
if command -v ffmpeg >/dev/null 2>&1; then
  echo "    OK  $(command -v ffmpeg)"
  # A browser opened from the desktop may not see the same PATH as this window.
  mkdir -p "$HERE/bin"
  ln -sf "$(command -v ffmpeg)" "$HERE/bin/ffmpeg"
else
  "$PY" -m pip install imageio-ffmpeg
  mkdir -p "$HERE/bin"
  rm -f "$HERE/bin/ffmpeg" # an old link would be followed, not replaced
  "$PY" -c "import imageio_ffmpeg,shutil,sys; shutil.copy(imageio_ffmpeg.get_ffmpeg_exe(), sys.argv[1])" "$HERE/bin/ffmpeg"
  chmod +x "$HERE/bin/ffmpeg"
  echo "    OK  ffmpeg ready"
fi

echo ""
echo "[4/5] Registering the native messaging host"
HOST_NAME="com.htu.bridge.transcriber"
HOST_PATH="$HERE/host.sh"
chmod +x "$HERE/host.sh" "$HERE/host.py"
if [ "$ID" = "$FIREFOX_ID" ]; then
  MANIFEST=$(printf '{\n  "name": "%s",\n  "description": "CourseLens local transcriber (yt-dlp + Whisper)",\n  "path": "%s",\n  "type": "stdio",\n  "allowed_extensions": ["%s"]\n}\n' "$HOST_NAME" "$HOST_PATH" "$ID")
else
  MANIFEST=$(printf '{\n  "name": "%s",\n  "description": "CourseLens local transcriber (yt-dlp + Whisper)",\n  "path": "%s",\n  "type": "stdio",\n  "allowed_origins": ["chrome-extension://%s/"]\n}\n' "$HOST_NAME" "$HOST_PATH" "$ID")
fi

install_manifest() {
  dir="$1"
  if [ -d "$(dirname "$dir")" ]; then
    mkdir -p "$dir"
    old=""
    [ -f "$dir/$HOST_NAME.json" ] && old=$(cat "$dir/$HOST_NAME.json")
    printf '%s' "$MANIFEST" > "$dir/$HOST_NAME.json"
    # Keep the copies allowed before (a store install and a local one).
    [ -n "$old" ] && printf '%s' "$old" | python3 -c '
import json, sys
path = sys.argv[1]
new = json.load(open(path))
try:
    before = json.load(sys.stdin).get("allowed_origins", [])
except ValueError:
    before = []
if "allowed_origins" in new:
    new["allowed_origins"] = list(dict.fromkeys(before + new["allowed_origins"]))
    json.dump(new, open(path, "w"), indent=2)
' "$dir/$HOST_NAME.json"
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
"$PY" "$HERE/selftest.py" ping || echo "    Self-test failed - the extension will tell you what is missing."

echo ""
echo "Done. The CourseLens setup tab will say Ready, and transcripts start by themselves."
echo "First transcription downloads the Whisper 'small' model (~460 MB, one time)."
echo "To remove everything later: ./uninstall.sh"
