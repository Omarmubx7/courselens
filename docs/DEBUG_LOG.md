# Test locally and capture a bug

## Load the local build
Run `npm run package` first.

- **Chrome, Edge, Brave:** `chrome://extensions` (or `edge://`, `brave://`) → Developer mode → Load unpacked → `dist/latest/chrome-unpacked`. Turn off the store copy of CourseLens while testing, so only one copy reads the page.
- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → `dist/latest/courselens-firefox.xpi`. It goes away when Firefox closes. Do not load the `extension/` folder in Firefox: its manifest has no Firefox background.

After a code change: `npm run package`, then Reload the extension and the course tab.

## The video reader in a local copy
A locally loaded Chrome, Edge or Brave copy has its own extension ID, so the video reader does not know it. To test videos, open that copy's **Settings → Install the video reader** and run the installer. It replaces the allowed ID, so the store copy loses the video reader until you run the installer again from the store copy. Firefox uses the same ID for both.

## Record a bug
1. Open the CourseLens popup → **Report a bug** → tick **Record a debug log**.
2. Press **Clear debug log**.
3. Repeat the problem. You can close the popup; recording continues.
4. Note the time the problem happened.
5. Open the popup → **Save debug log**. The `.txt` lands in Downloads.
6. Send the file with three lines: what you did, what you expected, what happened.

## What is in the file
Line 2: extension version, browser, threads, memory (Chrome only), helper state and each captured course's status and size. Then one line per event: time, part (`course tab`, `background`, `popup`), event, details.

Not recorded: page text, titles, file names, cookies, tokens, `sesskey`, passwords. The file stays on the computer until you send it. It keeps the latest 3000 events.

## Reading it
| Event | Means |
|---|---|
| `background started` in the middle of a job | the browser stopped the background and restarted it |
| `tab hidden`, `tab frozen by the browser` | what the browser did to the course tab |
| `waiting for the tab to be shown` | the course opened in a background tab |
| `lanes` | one or two jobs at once (`count`), and the memory the video reader reported (`ramGb`, 0 = it did not say) |
| `auto read` | whether an automatic read started, and the last status |
| `job start` / `job step` / `job done` / `job failed` | one video or picture |
| `helper disconnect error` | the video reader stopped |
| `slow request` | the background took over 0.5 s |

## Compare Firefox and Chrome automatically
`node tools/sim/parity.js` reads one fake course in Firefox Developer Edition and in Edge or Brave and fails if the results differ.

If the popup says the video reader is set up for a different copy of CourseLens, this local copy has its own ID: press **Install the video reader** in it.
