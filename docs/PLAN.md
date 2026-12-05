# Product Plan

## Problem
HTU eLearning is behind a student login, so a student's AI tool cannot see the material. Students also re-explain the HTU/Pearson context every time they ask for help.

## Solution
A free Chrome extension that:
1. Reads course content from the student's logged-in session.
2. Attaches a one-time, customizable HTU + Pearson context pack.
3. Hands the result to the student's own AI (copy/download first, MCP later).

## Users
HTU students in Jordan on Pearson-based courses; later other universities with the same setup.

## Value
- Zero repeated context-setting.
- AI that understands Pearson criteria (Pass/Merit/Distinction, command verbs, brief structure).
- Zero AI cost for us: the student brings their own AI.
- Niche and hard to copy quickly: local knowledge + maintained selectors.

## Releases
- **v0.1 (MVP):** page to Markdown, context pack, student profile, copy/download.
- **v0.2:** whole-course crawl and bundle; transcript support.
- **v0.3:** local MCP server (list_courses, get_page, get_assignment_criteria, search_course).
- **v0.4:** remote config for selectors/packs; version checks.
- **Pro (later):** curated packs per major, multi-course sync, MCP bridge convenience, priority updates.

## Monetization (later)
Free core. Pro tier as above. Possible institutional deal with HTU.

## Success metrics
- 5 real students using it within a month of release.
- Under 1 minute from install to first useful AI answer.
- Extractor success rate above 90% across page types.
