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

Not sampled: `assignment`, `quiz`, `video`, `resource`.

- This course has **no** `mod/assign`, `mod/quiz`, `mod/url` or `h5p` modules.
- Its Assignment Brief is a `resource` that redirects to a **PDF** on `pluginfile.php`.
  Chrome's PDF viewer runs no content script, so PDFs are exported as links, not text.
