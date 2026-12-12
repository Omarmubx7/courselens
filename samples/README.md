# Sanitized sample pages

Captured from `elearning.htu.edu.jo` course 8356 (Networking) by
`tools/recon/fetch_samples.py`, then scrubbed (sesskey, emails, names, user ids).
Used by `npm test` (Node + jsdom) to test page-type detection and extraction.

| File | Page | Notes |
|---|---|---|
| `course_home.html` | `/course/view.php?id=8356` | Course outline: 13 sections, 122 activities |
| `lecture.html` | `/mod/page/view.php?id=166948` | Video lesson: a single Vimeo embed in `.generalbox` |
| `forum.html` | `/mod/forum/view.php?id=166850` | Announcements, empty state |
| `grades.html` | `/grade/report/user/index.php?id=8356` | Grade table |
| `sis_course_search.html` | `sis.htu.edu.jo/Classes.aspx` (SIS) | Course search form, scrubbed (name/ID/advisor removed, `__VIEWSTATE` blanked) |
| `sis_course_results.html` | `sis.htu.edu.jo/Classes.aspx` after searching | Results table `#t1`: course no., section, hours, instructor, time/room, prerequisite |

Not sampled: `assignment`, `quiz`, `video`, `resource`. SIS samples are read-only references for the SIS extractor; they contain no student identity after scrubbing.

- This course has **no** `mod/assign`, `mod/quiz`, `mod/url` or `h5p` modules.
- Its Assignment Brief is a `resource` that redirects to a **PDF** on `pluginfile.php`.
  Chrome's PDF viewer runs no content script, so PDFs are exported as links, not text.

- `sis_course_live.html`: SIS course search (Classes.aspx) as the owner saw it on 2026-12-07, search for 40201360 (Application Development, 5 sections, Year 2025 · First). Converted from windows-1256 to UTF-8; student name and ID replaced; ASP.NET state values and HTU Bridge's own buttons removed.

- `teams_files.html`: the Shared tab of the Business Process Support "General" channel (SharePoint document library, `filebrowser.html` frame) saved by the owner on 2026-12-11, cut down and scrubbed by `tools/recon/teams_samples.js` (names → "Person N", ids and tenant host removed).
- `teams_channel.html`: the same channel's Posts tab, **rebuilt** from the recon notes because the raw save was overwritten (same `data-tid` / id structure, shortened text). Replace it by re-saving a channel and running `node tools/recon/teams_samples.js "<saved page>.html"`.

- `teams_net_channel.html`: a real, scrubbed Posts tab (Networking, General) with five posts, a lab file attachment and a Stream meeting recording shared from a lecturer's OneDrive. Made with `tools/recon/teams_samples.js`, which strips hidden sign-in forms/tokens, share links and account names. Never commit a raw saved Teams page: it contains a live token.
