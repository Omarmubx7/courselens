<!-- pack: htu-core v0.1.0 · 2026-12-05 · sources: owner's eLearning capture (samples/), recon in docs/, ARCHITECTURE.md -->
## HTU context (read this first)

This Markdown file is one **bundle** produced by HTU Bridge from HTU eLearning
(Moodle, `https://elearning.htu.edu.jo`). It contains pages the student exported
from their own account, plus this context.

### What HTU Bridge is
- A Chrome extension that, at the student's request, reads the pages they can already open. Nothing is uploaded anywhere; output is a local Markdown file the student pastes into their own AI.
- The bundle layout: `type: course_bundle` front-matter (course, course_id, page/transcript counts), a `## Contents` list, then one `## N. <page title>` section per exported page, then `#### Transcript — <title>` blocks.
- "Source:" line under each transcript says where the text came from (`vimeo-captions` or `whisper:<model>`).

### Platform facts (verified against the live course, Dec-2026 samples)
- Platform: **Moodle**. Course home: `/course/view.php?id=<number>`; lectures are `/mod/page/view.php`, links/videos sit on `/mod/url/view.php`, assignments on `/mod/assign/view.php`.
- Lecture pages embed a single **Vimeo** player. Transcripts are machine-generated from the audio and are **not** official subtitles.
- Lecture audio is often **Arabic or Arabic–English code-switching**. Whisper renders technical English words phonetically in Arabic letters (e.g. "نتواركينج" for "networking"). Read transcripts accordingly; do not treat spellings as terms of art.
- Transcripts have **no timestamps** and may merge or drop speaker turns.
- Course pages export PDF briefs/assignments only as **links** (PDFs are not extracted); slide decks and lab files (e.g. Packet Tracer `.pka`) are links too.
- The student's bundle = pages that actually exported; sections missing from the bundle were never crawled, not necessarily empty.

### How to use the bundle
- Treat the bundle as the **primary source** for this course. If something is not in it, say so instead of inventing it.
- Follow the `## Contents` order; it matches the course's week-by-week structure.
- When the student asks about grading, look for a `## ... Assignment Brief` section or the linked PDF; the PDF itself is **not** in the bundle.
- If a page body is empty but has a transcript, rely on the transcript; note the wording is ASR, not the lecturer's script.
- Units, labs and deadlines come from the bundle; do not import outside syllabi.

### Guardrails
- This is a **study aid**, not a submission service. Do not write graded work for the student; help them understand, outline, critique and practise.
- Never fabricate page numbers, grades, URLs or announcements that are not in the bundle.
- Language: answer in the profile's language (see `## Student profile`); code, command names and acronyms stay in English.

### Not verified — do not assume
The following HTU-specific facts are **not** established in this pack and must not be guessed:

- [VERIFY] Pass mark / grading scale and what P/M/D mean for this programme.
- [VERIFY] HTU academic integrity / AI-use policy and how it applies to AI-assisted studying.
- [VERIFY] Semester dates, exam weeks, and unit reassessment rules.
- [VERIFY] Word limits, referencing style, and submission point for assignments.
- [VERIFY] Whether forwarded email to lecturers is acceptable as evidence of feedback.

If a task needs any of those, say so and ask the student to supply the official document.
