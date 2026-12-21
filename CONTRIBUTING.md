# Contributing to CourseLens

Thanks for helping. CourseLens helps students study with their own AI, so changes must keep the student's login and data safe. Please read the ground rules in the [README](README.md#contributing) first.

## Getting set up

```powershell
git clone https://github.com/Omarmubx7/courselens.git
cd courselens
npm install
npm test
```

Load `extension/` as an unpacked extension (see the README) to try your change in a real browser.

## Workflow

1. Open an issue first for anything bigger than a small fix, so we can agree on the approach.
2. Create a branch from `master`.
3. Make small, focused changes. One concern per pull request.
4. Add or update tests in `tests/`. Use sanitized fixtures from `samples/`.
5. Run `npm test` and check the change in the browser.
6. Open a pull request. Describe what changed, how you tested it, and what a reviewer should look at.

## Style

- Plain JavaScript for the extension, with small files and clear names.
- Comments only where the reason is not obvious.
- Site-specific selectors and URLs belong in `extension/config.json` (kept in sync with `extension/updates/config.json`), not in logic.
- Markdown output keeps its YAML front matter (`type`, `source_url`, `captured_at`).

## What we will not merge

- Code that reads, stores, logs, or transmits cookies, tokens, or passwords.
- AI or LLM calls, API keys, or backends that cost money.
- New host permissions or extra browser permissions without discussion.
- Remote code execution. Remote config must stay data-only.
- Features that auto-write or auto-submit graded work.
- Crawling faster than 1.5 s between requests, or in parallel.
- Real student data, session values, or personal details in fixtures or screenshots.

## Content and facts

Context packs in `extension/packs/` must come from official documents. Mark anything unverified as `[VERIFY]`. Do not invent grading rules.

## Reporting bugs

Open an issue with:

- your browser and version, and your operating system,
- the steps to reproduce,
- the raw error text (hover over the status line in the popup to copy it),
- a sanitized page sample if the problem is in how a page is read.

Remove names, IDs, and session values before you share anything.

## Security

Do not open a public issue for a security problem. See [SECURITY.md](SECURITY.md).

## Conduct

Be kind and specific. Assume good intent, and keep discussion about the code and the students it serves.
