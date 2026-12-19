# CourseLens promo: assets sheet

English only, 1080x1920, 32 s. Root composition: `index.html`. Latest render: `out/courselens-promo-en-v8.mp4` (approved by the owner for picture and sound).

## Voice

| Asset | File | Source | Status |
|---|---|---|---|
| Narration, final | not in project yet | ElevenLabs `eleven_v4`, voice id `cBTYF7NiJbR8Bvmdeuse`, 1 take, 457 credits | Generated in flow `VAvB1wdpBHDKBJlwkJvj`; download and fit to 32 s still to do |
| Narration, placeholder | `audio/narration-normal.mp3` | Local Kokoro `bm_george`, free, no processing | In use in v6 |
| Rejected takes | `audio/narration-scifi.mp3`, `narration-george-clean.mp3`, `narration-raw.wav`, `narration-george-raw.wav` | Local Kokoro | Not used; safe to delete |
| Script text | `audio/narration.txt` | Old Stan Lee script | Out of date; replace with the approved script below |

Approved script (about 75 words): "Your AI can't see your eLearning. With CourseLens, it can. Until now, you copied it by hand. Page after page. By page one hundred, the hour was gone. One click. CourseLens reads your course, videos included, and builds one prompt. Paste it into any AI you choose. It never sees your password. Your courses stay on your computer. Any Moodle eLearning. Tested at HTU, the University of Jordan and Zarqa University. CourseLens. Let your AI see your course."

## v7 (current): original sound effects and music bed

Everything in `assets/sfx/cl/` is synthesized from math by `build/make-sfx.mjs` (no samples, no third-party audio, no licence to check). Rebuild: `node build/make-sfx.mjs`, then convert each wav to mp3 with ffmpeg. Files: dead, open, counter (ticks follow the on-screen count), gone, press, scan, pops, merge, prompt, ai, privacy, moodle, pills, end, pad (quiet bed). Voice: `audio/narration-eleven-mix.mp3` (ElevenLabs take, leveled with loudnorm). Render loudness: -16.8 LUFS integrated.

The HeyGen files below are the v6 set and are no longer used.

## Sound effects (HeyGen catalog, Free plan) - v6, unused

| File | Catalog id | Used for |
|---|---|---|
| `assets/sfx/hf/shutter.mp3` | sfx_002 | Hook, one click |
| `assets/sfx/hf/whoosh.mp3` | sfx_001 | Scene changes |
| `assets/sfx/hf/tick.mp3` | sfx_004 | Page counter |
| `assets/sfx/hf/focus.mp3` | sfx_006 | One click |
| `assets/sfx/hf/chime.mp3` | sfx_005 | Prompt complete |
| `assets/sfx/hf/bass.mp3` | sfx_003 | "The hour was gone" (7.3 s tail, slot 2.5 s) |

Originals: `.media/audio/sfx/sfx_001..006.mp3`. Commercial-use terms for the HeyGen catalog are not verified yet.

Unused Pixabay copies (Pixabay Content License): `assets/sfx/click`, `impact-bass-1`, `ping`, `pop`, `whoosh`, `whoosh-short`.

## Music

None yet. Proposed: one low ambient bed from the HeyGen music catalog, about 18 dB under the voice, ducked 6 dB on speech. Not added.

## Visual assets

| Asset | File | Source and licence |
|---|---|---|
| CourseLens eye | `assets/logo/courselens-eye.svg` | Project's own mark |
| Claude logo | `assets/logo/claude.svg` | Used only to mean "any AI you choose" |
| ChatGPT logo | `assets/logo/ChatGPT-Logo.svg` | Same |
| Gemini icon | `assets/logo/Google_Gemini_icon_2025.svg` | Same |
| Archivo | `assets/fonts/archivo-latin-wght-normal.woff2` | Open font (SIL OFL) |
| JetBrains Mono | `assets/fonts/jetbrains-mono-latin-wght-normal.woff2` | Open font (SIL OFL) |
| Readex Pro (Arabic, Latin) | `assets/fonts/readex-pro-*.woff2` | Open font; unused in English cut |
| GSAP | `assets/gsap.min.js` | Animation library, bundled |

No university logos, per `docs/RENAME_PLAN.md` section 5. Universities named: HTU, University of Jordan, Zarqa University (tested only).

Palette: paper #f2f3f5, ink #0d0d11, red #e5323f, deep red #a3132a, grey text #2a2a33.

## Housekeeping

- `compositions/camcorder-hud.html` is unused (installed by mistake); safe to delete.
- Backups: `.hyperframes/index-v1-backup.html`, `index-v2-backup.html`.
- Renders: `out/courselens-promo-en.mp4` (v1) through `-v6.mp4`.
- ElevenLabs free-plan output is non-commercial and asks for attribution. The SFX takes made earlier (about 700 credits) live only in ElevenLabs flows and are not in this project.

## Rebuild

From `promo/courselens/`:

```
node C:/Users/omara/.claude/skills/hyperframes/scripts/plugin-cli.mjs check
node C:/Users/omara/.claude/skills/hyperframes/scripts/plugin-cli.mjs render --output out/<name>.mp4
```

## Open items

1. Download the ElevenLabs take, fit it to 32 s, swap it into the `narration` audio element, render v7.
2. Decide on a music bed.
3. Confirm HeyGen SFX commercial terms and ElevenLabs attribution before posting.
4. Tick Phase 9 in `docs/PHASES.md` only after the video is approved.
