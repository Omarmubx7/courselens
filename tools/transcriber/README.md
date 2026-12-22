# Transcript helper (native messaging)

Gives the extension real lecture transcripts with **your own** tools, locally.

- Tries Vimeo captions first (`yt-dlp --write-subs`).
- No captions (the normal case on HTU lectures) → downloads the audio and runs **Whisper**.
- Results are returned to the extension and cached here in `cache/` (git-ignored, personal data).

Nothing leaves the machine. No account, no API key, no cost.

## Requirements

- Python 3.9+ on `PATH`
- `yt-dlp` and `openai-whisper` (the installer puts them in `venv/`)
- `ffmpeg` on `PATH` (used by yt-dlp and Whisper)

## Install (one button, recommended)
Open the extension popup → **Transcript helper setup…** → it shows exactly what will be installed (Python packages, ffmpeg, native host) and downloads the right installer for your OS. You run it once; nothing auto-installs. The setup page also verifies the install with one click.

## Install (manual)

1. Load the extension (`chrome://extensions` → Load unpacked → `extension/`).
2. Copy the extension **ID** shown on its card.
3. From the repo root (Windows):

```powershell
powershell -ExecutionPolicy Bypass -File tools\transcriber\install.ps1 -ExtensionId <id>
```

   macOS/Linux: `./tools/transcriber/install.sh <id>`

4. Reload the extension. The next course crawl runs the transcript pass by itself.

The installer checks Python, makes a private environment in `venv/` next to the helper, installs
`yt-dlp` + `openai-whisper` into it, checks for `ffmpeg`,
registers the native host for Chrome (and Edge), and runs a self-test. Re-run it if anything was
missing; it is idempotent.

The installer writes `com.htu.bridge.transcriber.json` here and registers it under
`HKCU\Software\Google\Chrome\NativeMessagingHosts\` (current user, no admin).
Re-run it if the extension folder moves (the unpacked ID is derived from the path).

## Check it without Chrome

The packages live in the helper's own environment, so check with its Python: `tools\transcriber\venv\Scripts\python.exe` on Windows, `tools/transcriber/venv/bin/python` on macOS/Linux. (If Windows could not make one, plain `python` is the right one.) If you installed from the setup page, use **Check my installation** there instead.

```powershell
tools\transcriber\venv\Scripts\python.exe tools\transcriber\selftest.py ping
tools\transcriber\venv\Scripts\python.exe tools\transcriber\selftest.py transcript 1098115072 30930f4e7c
```

Expect `ok: True` and the first 500 characters of the transcript.

## Model

Default `small` (good accuracy, roughly realtime on CPU). Override per machine:

```powershell
setx HTU_WHISPER_MODEL base     # faster, weaker
setx HTU_WHISPER_MODEL medium   # slower, better
```

Restart Chrome after changing it. First run downloads the model into
`%USERPROFILE%\.cache\whisper`.

Verified end to end on a real BPS lecture (Vimeo `1098115072`) with `small`: yt-dlp downloads the
audio, Whisper returns ~5.6k characters of Arabic, the text is cached here and reused instantly on
the next run.

## Files

- `host.py` the host; speaks Chrome's length-prefixed JSON over stdin/stdout
- `host.cmd` launcher Chrome starts
- `install.ps1` registry + manifest, one time
- `selftest.py` manual check
- `cache/<video-id>.json` transcripts already produced (delete to force a redo)

## Limits

- Vimeo only. YouTube or direct MP4 links are kept as links.
- The host is killed when the extension cancels the transcript pass; cached videos stay.
- `HKCU` registration is Chrome-specific. Edge uses
  `HKCU\Software\Microsoft\Edge\NativeMessagingHosts\` with the same manifest.
