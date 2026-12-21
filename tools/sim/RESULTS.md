# Laptop simulation results (2026-12-21, extension 0.15.3)

Run on a Ryzen 5 7535HS (6 cores, 12 threads, 15 GB), on mains power, "Beast Mode" plan.
Profiles pin the helper to N threads and tell it the RAM. RAM is measured, not capped.

## Transcript helper (`python tools/sim/helper.py <low|mid|high> <video|ocr> <file>`)

4 minutes of speech and one dense text slide.

| | Low (4 threads, 4 GB) | Mid (8 threads, 8 GB) | High (12 threads, 15 GB) |
|---|---|---|---|
| Transcribe 4 min | 585 s | 303 s | 293 s |
| 1-hour lecture at that rate | about 2.4 h | about 1.3 h | about 1.2 h |
| Whisper peak RAM | 1.3 GB | 1.7 GB | 1.7 GB |
| Read one slide (OCR) | 127 s | 130 s | 69 s |
| OCR peak RAM | 2.0 GB | 2.2 GB | 2.1 GB |

Read with care:

- All runs used the **openai-whisper fallback**: no faster-whisper model is cached on this computer. faster-whisper is **not measured**.
- Low should use the `base` model. It is not cached here, so `small` ran. The low column is worse than a real low-end student would likely see.
- Low is pinned to 2 physical cores. A slower processor per core is not simulated.
- Mid runs two helper processes at once (`sw.js` checks threads only), so Whisper plus OCR is about 3.9 GB on an 8 GB laptop. That sum comes from separate runs.
- On Low one process does both jobs and keeps both models (from the code, not measured).

## Course size (`node tools/sim/storage.js`)

Real `sw.js`, stubbed browser and helper, random text.

| Pages / videos | Course | Written to storage | Time | Time without `bundle.js:212` |
|---|---|---|---|---|
| 20 / 5 | 0.2 MB | 17 MB | 13.5 s | 0.5 s |
| 80 / 15 | 0.6 MB | 209 MB | 128 s | 7 s |
| 160 / 30 | 1.3 MB | 831 MB | 388 s | 4 s |

## Background tab (`node tools/sim/background.js`)

A course opened in front is read. A course opened in a background tab and shown later is **not** read.

## Findings, in fix order

1. **Feedback button is dead.** `bridge.mubx.dev` has no DNS record; `popup.js:1001` still opens it. `https://courselens.mubx.dev/feedback` works.
2. **Slow regex**, `lib/bundle.js:212`. Its time grows with the square of line length, and PDF pages are one line each. It runs in the background after every transcript, and in the popup on copy (`popup.js:55`, `popup.js:374`).
3. **Background-tab course never starts** (`crawl.js` `autoStart`, no `visibilitychange` retry).
4. **Storage rewrite:** every progress step rewrites the whole course. Fixing the layout needs a migration (the `crawl:<id>` key must keep working).
5. **Weak laptops:** check the installer really caches a faster-whisper model; choose one or two lanes from RAM as well as threads.
6. **Automatic recapture** after 24 h and after every update (`lib/auto-rule.js`): to confirm whether this is unwanted.
7. **Firefox:** not simulated. Needs a test in a real Firefox.

Already handled: page timers in hidden tabs (`crawl.js` waits in the background). A discarded tab on a low-RAM laptop is untested.

## After the fixes (0.16.0)

- Same stubbed course sizes: 0.5 s, 1.9 s and 5.6 s (was 13.5, 128 and 388 s). Storage writes are unchanged.
- A course opened in a background tab is now read when the tab is shown.
- `node tools/sim/parity.js`: Firefox 163 Developer Edition and Edge produce identical course files from a fake course. Before the fix, Firefox failed to read every PDF and Word file (`content is not defined`).
- Still open: findings 4 to 6, the feedback mailer on the new domain (POST returns 405; needs `npx wrangler deploy` in `feedback-worker/`).
- Only one course is read at a time now, also with several course tabs open. The debug log adds about 0.1 MB of writes on the 160-page run.
- `tools/store/firefox-check.js` is updated to the current setup flow and passes.

## Lanes and storage writes (0.16.0, later on 2026-12-21)

**One or two lanes** now depends on memory as well as threads: two only with 8+ threads and 11+ GB, asked from the helper (`cmd: "info"`). Below 11 GB the helper also unloads the idle model before loading the other one.

One helper process, speech then a slide then speech, `openai-whisper small`:

| | Keeps both models | Unloads the idle one |
|---|---|---|
| Peak memory | 2.9 GB | 2.2 GB |
| After reading the slide | 1.7 GB | 0.9 GB |

Limits: the audio was 20 s of noise, OCR had one thread, `faster-whisper` was not measured. The earlier 3.9 GB figure for two processes on 8 GB is a sum of separate runs.

A helper installed before this change does not answer `info`, so those computers use **one lane**, also 16 GB ones that had two. It also does not unload. `HELPER_VERSION` was not raised, so students are not asked to reinstall.

**Storage writes** (`node tools/sim/storage.js`, same stubs): progress is kept in `crawlprog:<id>`; pages stay in `crawl:<id>`.

| Pages / videos | Written before | Written after |
|---|---|---|
| 20 / 5 | 17 MB | 4 MB |
| 80 / 15 | 209 MB | 42 MB |
| 160 / 30 | 831 MB | 156 MB |

Left: each new page still rewrites the course (103 MB of the 156), and the course file is rebuilt after each transcript (48 MB). Reads are unchanged.
