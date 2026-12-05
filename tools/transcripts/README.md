# Transcript prototype (owner's working scripts)

These two scripts already work for the owner's own account and are the reference for the extension.

1. `extract.py`: logs in with the owner's `MoodleSession` cookie (env var `MOODLE_SESSION`), reads the course structure via the Moodle AJAX service `core_courseformat_get_state`, visits every `page`/`url` activity, and writes video-like links to `found_videos.txt` (format: `name | tag | url`).
2. `transcribe.py`: reads `found_videos.txt`, tries existing captions with yt-dlp (Vimeo needs `--referer https://elearning.htu.edu.jo/`), falls back to Whisper (`small`), writes `transcripts/NN_name.txt` and `all_transcripts.txt`.

Run: `pip install -r requirements.txt` (Whisper also needs ffmpeg), set `MOODLE_SESSION`, edit `COURSE_ID`, then `python extract.py` and `python transcribe.py`.

## Rules
- These are the OWNER's personal tools. Do NOT ship any cookie-based flow to other students.
- The extension replaces `extract.py` by doing the same work inside the student's logged-in browser (no cookie access).
- Transcription (yt-dlp + Whisper) stays a local, optional tool for now; the extension only finds and exports the video links.
