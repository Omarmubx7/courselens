# Risks and Rules
1. **HTU terms / IT policy:** automated access may be restricted. Keep crawling user-initiated and slow; consider approaching HTU as a partner before wide release.
2. **Academic integrity:** position as study support. Do not generate or encourage auto-written submissions.
3. **Site changes break selectors:** mitigated by config-driven selectors + phase 5 updates.
4. **Privacy:** no cookies, no credentials, no server-side storage of student data. Local only.
5. **Store review:** minimal host permissions, no remote code, clear privacy policy.
6. **Context pack accuracy:** wrong Pearson info hurts students. Source from official docs; mark [VERIFY]; add version + date to each pack.
7. **Transcripts:** may not be accessible; have a manual-attach fallback.
8. **Local storage quota:** crawl results live in `chrome.storage.local` (~10 MB without the `unlimitedStorage` permission, which we do not request). A very large course could hit the limit; the crawl then keeps running but pages stop being saved. Watch this on real courses before shipping; if needed, ask before adding a permission or move storage to IndexedDB.
9. **Crawl volume:** 122 activities at >=1.5 s is ~3 minutes of requests. Keep it user-initiated, cancellable, and never on a timer.
10. **Expired session:** the crawl surfaces "session expired"/"sesskey not found" instead of silently exporting login pages.
