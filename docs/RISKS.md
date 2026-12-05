# Risks and Rules
1. **HTU terms / IT policy:** automated access may be restricted. Keep crawling user-initiated and slow; consider approaching HTU as a partner before wide release.
2. **Academic integrity:** position as study support. Do not generate or encourage auto-written submissions.
3. **Site changes break selectors:** mitigated by config-driven selectors + phase 5 updates.
4. **Privacy:** no cookies, no credentials, no server-side storage of student data. Local only.
5. **Store review:** minimal host permissions, no remote code, clear privacy policy.
6. **Context pack accuracy:** wrong Pearson info hurts students. Source from official docs; mark [VERIFY]; add version + date to each pack.
7. **Transcripts:** Vimeo exposes no caption tracks on these lectures; text comes from a local native host (yt-dlp + Whisper). If the helper is missing or fails, the bundle still builds with video links and the popup shows the reason.
8. **Local storage quota:** crawl results live in `chrome.storage.local` (~10 MB without the `unlimitedStorage` permission, which we do not request). Pages + transcripts + one bundle are stored there; a very large course could hit the limit and pages would stop being saved. Watch this on real courses; if needed, ask before adding a permission or move storage to IndexedDB.
9. **Crawl volume:** 122 activities at >=1.5 s is ~3 minutes of requests. Keep it user-initiated, cancellable, and never on a timer.
10. **Expired session:** the crawl surfaces "session expired"/"sesskey not found" instead of silently exporting login pages.
11. **Transcription cost:** Whisper runs on the student's CPU; ~1x realtime with `small`. 122 lectures of ~10 minutes is hours, so the transcript pass is cancellable, resumable via cache, and does not block using links. Do not move it into the cloud (cost + privacy).
12. **Native host trust:** the helper is installed by the student, listens only on Chrome's stdio pipes, and never touches cookies. It does download from Vimeo with the eLearning Referer, same as the owner's prototype.
13. **Service worker lifetime:** a long transcript pass depends on the open native port keeping the worker alive; if Chrome recycles it, the popup detects a stale `transcribing` state (>20 min without progress) and rebuilds the bundle from cached transcripts.
14. **SIS markup drift:** the SIS content script pins to current `Classes.aspx` ids/`data-label` cells. If HTU reskins the portal, the button parses 0 rows (never throws and never blocks the page) — re-capture a sample and adjust the ids.
15. **Store review:** `nativeMessaging` and two host permissions need the written justifications in `docs/STORE.md`. Do not add permissions without updating that file and the privacy policy.
