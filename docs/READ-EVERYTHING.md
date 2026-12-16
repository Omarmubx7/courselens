# Read everything, locally

Goal: every file a course shows ends up as text in the course file, on Chrome
and Firefox alike, with nothing leaving the student's computer. No AI service,
no API keys, no server. Hard rules in `AGENTS.md` still apply: the browser
attaches the session, nothing reads cookies, only HTU hosts are fetched.

## Two readers

| Where | Needs install? | Reads |
|---|---|---|
| **Extension** (both browsers) | no | PDF with text, Word/PowerPoint/Excel (`docx pptx xlsx`), OpenDocument (`odt odp ods`), `rtf`, `html`, `epub`, text and code files, `csv`, `zip` (the readable files inside) |
| **Local helper** (the existing transcript helper, `extension/install/host.py`) | yes (one click, already used for Whisper) | video and audio files (`mp4 webm mov mkv m4a mp3 wav`, Vimeo), pictures (`png jpg gif bmp webp`), scanned or picture-only PDFs, pictures inside slides |

The helper uses models already trained for this, run on the student's own computer:

| Job | Engine | Why |
|---|---|---|
| Speech to text | Whisper models run by faster-whisper (fallback: openai-whisper); `base` on small computers, `small` otherwise | Arabic, English and code-switching |
| Pictures to text (OCR) | EasyOCR, Arabic + English | runs on the PyTorch Whisper already installs; no extra engine |
| PDF pages to pictures | PyMuPDF | small pip package, no system install |
| Video/audio to sound | ffmpeg (already installed) | any container or codec |

## How a file reaches the helper

The helper never downloads course files itself (that would need the
student's cookie). The extension fetches the file with the student's own
session, then streams the bytes to the helper over native messaging in
512 KB pieces (`file_begin` / `file_chunk` / `file_end`), and asks for text
(`read_file`). The helper writes the pieces to a temporary folder, reads them
and deletes the folder. Results are cached by file id, like transcripts.

## Firefox parity

Firefox blocks pdf.js and the browser's stream objects from working on a
content script's data ("Permission denied to access property ..."). Files are
meant to be read in the background page there, but the crawl detected Firefox
by `content.fetch`, which some Firefox builds lack; then it read files in the
content script and failed. Firefox is now detected from the extension's own
address (`moz-extension:`), and any browser retries a refused read in the
background page.

## Fast first, heavy later (the "load balancer")

The course file is built the moment the capture ends; transcripts are a
separate background job that adds each transcript to the file as it lands.
Quick work goes first (Vimeo captions), long uploaded videos last. Whisper
already uses every CPU core for one video, so two Whisper jobs at once on one
laptop are not faster and double the memory, so there is only ever one.
Since 0.9.36 pictures are read in a second lane beside the video, and long
recordings are saved piece by piece so they resume. What can still overlap is
downloading the next video while the current one transcribes (item 9).

## Order of work

1. [x] Firefox: detect it from the extension address; refused reads retry in the background page (0.9.32).
2. [x] Direct video/audio files in Moodle (`pluginfile.php/...mp4`) collected for transcripts; the background downloads them and streams them to the helper; ffmpeg + Whisper (0.9.32; needs the updated helper).
3. [x] Extension reads OpenDocument, `rtf`, `html`, `epub`, and readable files inside `zip` (0.9.32).
4. [x] Course file updates after each transcript; Vimeo before uploaded files (0.9.32).
5. [x] Helper: OCR for pictures and picture-only PDFs (EasyOCR + PyMuPDF), optional install pinned to the installed PyTorch; a missing engine is reported once, never fatal; words put in reading order (right to left for Arabic lines); PDF pages that do have text skip OCR (0.9.33).
6. [x] After the capture, pictures and picture-only/unreadable PDFs go to the helper (same background pass as videos: Vimeo, then pictures, then uploaded videos); the course file gets "Text read from pictures" and its "not readable" notes are corrected (0.9.33).
7. [ ] Old binary Office (`doc ppt xls`): helper converts with LibreOffice when installed, otherwise flags it.
8. [ ] Pictures inside `pptx`/`docx`: helper OCRs the media folder.
9. [ ] Helper downloads/receives the next video while the current one transcribes (two worker threads).
10. [ ] Teams/SharePoint files through the same helper path.

## Needs the owner's OK first

- **A transcription server** (for computers too weak to do it themselves): not built. It costs money every month, lecture audio would leave the student's computer, and it breaks the no-backend rule in `AGENTS.md`. If it is ever needed: opt-in, and each lecture transcribed once and shared, not once per student.
- **Live video / live lectures**: capturing a tab's sound needs the `tabCapture` (or `offscreen`) permission. Hard rule 2: ask first.
- **Describing diagrams** (not just reading their words): a local picture-describing model (for example Florence-2, about 1 GB). Local and free, but it is a model that writes text, so it needs a decision against "no AI calls".
- **Packet Tracer `.pka`**: encrypted format; reading it means reimplementing a reverse-engineered decoder. Flag only, for now.
