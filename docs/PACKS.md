# Context packs

Packs are the Markdown blocks prepended to every export (bundle, single page).
They exist so the student's AI gets HTU/Pearson context it cannot know.

## Files

```
extension/packs/htu-core.md             global rules, platform facts, guardrails
extension/packs/pearson-criteria.md     Pearson command-verb glossary + brief-working checklist
extension/packs/courses/<code>.md       one per course, where <code> = slug of the course name before "("
```

The popup derives the course code the same way (`networking-fall-27` from
"Networking-Fall/27 (All sections)") and loads `packs/courses/<code>.md` when it
is listed in `packs` in `extension/config.json` (mirrored to `updates/config.json`).
`packs.test.js` keeps the filename, the `<!-- pack: name vX.Y.Z -->` header, and
the config version in sync.

## Provenance rule (non-negotiable)

Every factual claim in a pack must come from one of:

1. The owner's official documents (e.g. `docs/sources/pearson-command-verbs.md` — Pearson's glossary of command verbs for internally assessed units).
2. The owner's own eLearning capture (`samples/`).
3. An explicit `[VERIFY]` marker for anything not yet confirmed.

Never invent HTU rules, Pearson criteria, grading scales, deadlines or policies.
Bump the header version + the config entry together when a pack changes.

## Current status

| Pack | v | Contents | Missing |
|---|---|---|---|
| htu-core | 0.1.0 | How to read a bundle; verified platform facts (Moodle, Vimeo, ASR transcripts, Arabic/English mix); study-aid guardrails | HTU grading scale, AI/plagiarism policy, semester dates, reassessment rules, referencing style — needs the student handbook / briefs |
| pearson-criteria | 0.2.0 | Pearson command verbs (official glossary, VER BATIM source in `docs/sources/`), Pass/Merit/Distinction working method | Official unit/brief criteria are per-assignment; add when a brief is available |
| courses/networking-fall-27 | 0.1.0 | Week-by-week map, labs, assessment assets, from `samples/` (course 8356) | Unit title/code, learning outcomes, assessment criteria — in the Assignment Brief PDF (linked, not extracted) |

## Adding a course pack

1. Capture samples (`tools/recon/fetch_samples.py`) and note the course id.
2. Create `extension/packs/courses/<code>.md` with header `<!-- pack: <code> v0.1.0 · YYYY-MM-DD · sources: ... -->`.
3. Add `"<code>": "0.1.0"` to `packs` in **both** config files.
4. `npm test` (pack checks run there).
