# Rename and relaunch plan

Status: **planning only. No code changed yet.**

Today's name, "HTU Bridge", has the university's name in it. That blocks store and brand use, and it limits the product to one university. The goal is a neutral name that works for any Moodle university, with a new domain, new SEO, and a new promo video that is honest about which universities are tested.

**What the product does (owner's words):** the AI gets the context of your course on its own, without you copying anything. The extension keeps an eye on your eLearning and feeds it to your AI.

**Tagline idea:** "Your AI sees your course. No copy-paste."

## 1. Decisions needed from you

1. **Name: CourseLens (chosen by owner).** Still to do before buying anything: a real trademark search at the USPTO for "CourseLens" (classes 9, 41, 42), a check of app stores, and a domain check. A quick web search found no exact CourseLens mark, but it did show similar names (CourseFlow, EdTechLens, Coursology). Avoid **Moodle** (registered mark) and **Loom** (Atlassian).
2. **Domain: `courselens.mubx.dev` (owner's choice).** It is a subdomain of mubx.dev, so no new domain purchase is needed. Create the DNS record for it, then point `bridge.mubx.dev` to it with a permanent (301) redirect. Keep `bridge.mubx.dev/feedback.html` working, because installed copies open it. Canonical URLs, sitemap and og:url use `https://courselens.mubx.dev/`.
3. **Portfolio.** `me.mubx.dev` is your personal portfolio. It is a separate repo, and I need its path. `mubx.dev` is the agency site, not the portfolio, so it is not touched by the portfolio step.
4. **Monetization: yes.** `AGENTS.md` currently says no paid backend, no API keys, and no analytics. Monetizing needs those rules changed first, and that is your call. Options still open: a one-time store price (Chrome Web Store and Firefox differ on paid add-ons, check before choosing), or donations. Nothing is built until you approve the rule change.
5. **Universities in the video.** Which ones to name. Only tested ones (see section 5).

## 2. What is in the repo (scan results)

- 2,128 matches across 136 files for "htu" or "bridge".
- About 1,180 of those are in `samples/`, which are saved real pages used as test fixtures. **Do not edit `samples/`.**
- Also leave alone: `private/`, `secrets/`, `vendor/pdfjs`, `tests/fixtures/hello.pdf`, and `tools/transcripts/` (owner's prototype).
- `secrets/moodle_session.txt` is in the working folder. It is gitignored, and it probably holds a session cookie. I did not open it, per hard rule 1. Please say if you want it moved out of the repo or deleted.

## 3. Three buckets, not one find-and-replace

### Bucket A: IDs that must not change (installed copies depend on them)

| Item | Where | Why |
|---|---|---|
| Firefox add-on id `htu-bridge@htu-bridge` | `extension/manifest.json`, `docs/STORE.md` | Changing it makes Firefox treat it as a new add-on. The transcript helper also relies on it. |
| Native host `com.htu.bridge.transcriber` | `extension/background/sw.js`, `tools/transcriber/` installers | Registered on students' computers. A change means every student reinstalls the helper. |
| Native host `com.htu.bridge.mcp` | `extension/background/sw.js`, `mcp-server/` installers | Same as above. |
| Installer folders and registry keys | `extension/install/`, `mcp-server/install.*`, `tools/transcriber/install.*` | Changing them strands existing installs. |
| `chrome.storage` keys (for example `crawl:<courseId>`) | `extension/` | Changing them loses students' saved courses. |
| `HTUBridge` JS namespace | `extension/content/*.js`, tests | Internal only. Renaming it gains nothing and touches every test. |
| Feedback endpoint `https://bridge.mubx.dev/feedback.html` | `extension/popup/popup.js` line 1001 | The only remote URL an installed copy calls. Keep it working until the redirect is confirmed. |
| Remote config and GitHub URLs | `extension/`, `updates/` | Keep working. Only the repo rename changes GitHub links, and GitHub redirects old ones. |

If we later want these renamed as well, that is a separate migration release with a helper reinstall. Not part of this rename.

### Bucket B: display name (replace these exact tokens)

- `HTU Bridge`, `HTU Bridge` in all languages (check the Arabic spelling too).
- `htu-bridge` **only** where it is a file or package name: `package.json`, `htu-bridge-<v>-chrome.zip` and `.xpi` (packaging), `README.md` repo tree, `docs/TESTING.md`.
- `htubridge` in the AMO URL and `README.md` (new AMO slug, see Phase 8).
- The logo: `site/public/img/logo.svg`, `extension/icons/logo.svg`, `promo/assets/logo.svg`, and `tools/icon/make_icon.py` (regenerates icons).
- Copy written around the old name needs rewriting, not just a word swap. Examples: "For HTU students" in the manifest description, "across the bridge" in the site meta and `site/src/bridge3d.js`.

### Bucket C: university identity (keep as data)

- `elearning.htu.edu.jo`, `sis.htu.edu.jo`, `hatuniversity.sharepoint.com`, `htu-core.md`, and the HTU/Pearson context pack. These describe the university, not the product.
- Generalize the code that hard-codes HTU so that other Moodle sites get `packs/generic-core.md`. Per `AGENTS.md`, that is the existing rule.

## 4. Phases (in order)

**Phase 1. Name and domain.** You decide (section 1). Check trademark and domain availability before buying. Tell me the name; I will not guess the final one.

**Phase 2. Extension display strings.** Version bump **0.15.0** (MINOR: the name students see changes; one bump per build, per the memory rule).
- `extension/manifest.json`: `name`, `description`, `default_title`.
- `extension/popup/`, `extension/options/`, `extension/setup/` (`strings.js`, `index.html`, `setup.js`, `advanced.js`, `helper.js`).
- Keep `extension/config.json` and `updates/config.json` in sync.
- Keep all Bucket A items unchanged.

**Phase 3. Tests.** Many tests assert on the old strings (`popup.test.js`, `crawl.test.js`, `sis.test.js`, `teams*.test.js`, `setup.test.js`, and others). Update those. Run the full test suite.

**Phase 4. Docs.** `README.md` (title, badges, install links), `CONTRIBUTING.md`, `NOTICE`, `SECURITY.md`, `AGENTS.md` (the "What we are building" section and the role line), `docs/` (all files, including `PRIVACY.md`, `STORE.md`, `STUDENT_GUIDE.md`, `TESTING.md`). Keep the HTU domains in docs that describe the university.

**Phase 5. Site and SEO.** `site/index.html` (title, description, canonical, og:*, twitter:*), `site/public/sitemap.xml`, `site/public/robots.txt`, `site/public/llms.txt`, `site/src/i18n.js` (English and Arabic), `site/src/main.js`, `site/src/styles/main.css`, `site/feedback.html`. Rename `site/src/bridge3d.js` and its imports. Replace the logo.

**Phase 6. Feedback worker.** `feedback-worker/`: email subject and body, `wrangler.jsonc` worker name. Keep the public feedback URL working until the new domain's redirect is live.

**Phase 7. Packaging.** `tools/store/package.js` and related scripts produce the zip names. New names: `<newname>-<v>-chrome.zip` and `.xpi`. Old release names stay in old releases; say so in the release notes.

**Phase 8. External steps (you).**
- Chrome Web Store: rename the listing. The extension ID stays. Renames may go through review.
- Firefox AMO: rename the add-on. Check whether the old slug redirects before changing it.
- Edge and Opera: same, using the same zip.
- GitHub: rename the repo. Old URLs redirect. **Never create a new repo with the old name** (that breaks the redirect).
- Domain: point the new domain at the site. Set the old domain to a permanent (301) redirect to the new one, keeping `/feedback.html`.

**Phase 9. Video.** Rebuild the existing `promo/en` and `promo/ar` HyperFrames projects from the new name. Start from `promo/SCRIPT.md` and `promo/build/`. Read `promo/AGENTS.md` and `promo/CLAUDE.md` first.
- Message: "works with any Moodle-based university." Name only the universities that are tested (section 5).
- No university logos. They suggest endorsement.
- Output: new `promo/out/` mp4s, English and Arabic.

**Phase 10. Portfolio (me.mubx.dev).** Different repo. I need its path. Add the product under its new name, with the new link and screenshots. Do not touch the agency site (mubx.dev).

**Phase 11. Verify.**
- `npm test` passes.
- Load unpacked in Chrome and Firefox. Check the popup, options, and setup page show the new name.
- The feedback button opens the feedback page.
- Search the repo for leftover `HTU Bridge` (outside `samples/`, `private/`, `secrets/`, and Bucket A).
- Check the new site's canonical URL, og tags, sitemap, and `llms.txt`.

## 5. Universities: what the video can claim

- `PHASES.md` shows testing on **HTU, University of Jordan (UJ), and Zarqa** only (sample pages, extractor run).
- The video should say "any Moodle-based university" and list only tested ones. Anything else needs a real test first.
- Do not show university logos.

## 6. Monetization (you said yes)

`AGENTS.md` rules out a paid backend, API keys, and analytics. Monetizing needs those rules changed first. Each option changes the privacy policy and the store listing, so each needs its own decision before work starts. The rename does not depend on it.

## 7. Risks

- Store review: the name change in an update may trigger review.
- Installed Firefox copies keep the old display name until they update. That is fine.
- If the old domain is not redirected, installed copies lose the feedback link. Keep the redirect in place for a long time.
