# Test CourseLens on another device (free, no store account)

Chrome, Brave and Edge can run an extension straight from a folder ("unpacked") in Developer mode. No store account, no fee, and it works fully, including your sign-in.

## On your computer: make the test file
```
npm run package
```
This makes two files in `dist/`:
- `courselens-<version>-chrome.zip` for Chrome, Brave, Edge, Opera, Vivaldi
- `courselens-<version>-firefox.zip` (and the same file as `.xpi`) for Firefox

The newest build is **always also in `dist/latest/`** with the same names every time:
- `courselens-firefox.xpi` for Firefox
- `courselens-chrome.zip` and the unpacked folder `chrome-unpacked/` for Chrome-type browsers
- `VERSION.txt` says which version it is

Send the right one to the other device (USB stick, Google Drive, WhatsApp to yourself…).

## On the other device: Chrome, Brave, Edge, Opera, Vivaldi (Windows, Mac or Linux)
1. **Unzip** it into a folder that will stay put, e.g. `Documents\CourseLens`. Don't delete the folder later: the browser runs the extension from it.
2. Open the extensions page:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
3. Turn on **Developer mode** (switch at the top right; in Edge it's on the left).
4. Click **Load unpacked** and pick the unzipped folder (the one that has `manifest.json` directly inside it).
5. Pin it: puzzle-piece icon in the toolbar → pin **CourseLens**.

## Firefox Developer Edition: keep it installed (free, no signing)
Developer Edition (and Nightly) can run add-ons Mozilla has not signed. Normal Firefox can't.
1. Open `about:config`, accept the warning, search `xpinstall.signatures.required` and set it to **false** (double-click).
2. Open `about:addons` → gear icon ⚙ → **Install Add-on From File…** → pick `courselens-<version>-firefox.xpi`.
3. Click **Add**. If Firefox asks about access to `elearning.htu.edu.jo` and `sis.htu.edu.jo`, allow it.
4. Pin it: puzzle-piece icon in the toolbar → gear next to CourseLens → **Pin to Toolbar**.
It stays installed after restarts. To update: install the newer `.xpi` the same way.

Automatic check on your computer (uses a throwaway profile, not yours): `npm run package` then `npm run firefox-check`.

## On the other device: Firefox (free, two ways)
**Quick test (gone when Firefox closes):**
1. Unzip the Firefox zip into a folder.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on…** and pick the `manifest.json` inside the folder.
It stays until Firefox is closed; load it again next time.

**Keep it installed (still free):** submit the Firefox zip to addons.mozilla.org as **"On your own"** (unlisted). Mozilla checks it and gives you back a signed `.xpi` in minutes; drag that `.xpi` into any Firefox to install it for good. Normal Firefox only installs signed add-ons, which is why this step exists.

If the popup says **"Allow access to HTU sites"**, press it and accept: Firefox lets people switch site access off, and CourseLens can't read HTU pages without it.

Transcript helper on Firefox: install it from the setup page inside Firefox (More options → Install the video reader…). It registers for Firefox under the add-on id `htu-bridge@htu-bridge`.

## What to test (about 15 minutes)
- [ ] Popup opens anywhere and shows "Open your HTU eLearning".
- [ ] Sign in to eLearning, open a course: the capture starts and the % climbs.
- [ ] "Copy course for AI" → paste into your AI: the file starts with the prompt and the **Criteria target** table (if the course has a brief).
- [ ] Ask the AI for option 3 "Face the Examiner" with a short draft: you get a verdict per criterion.
- [ ] SIS → course list (`Classes.aspx`), pick 2025 / First, open "Search many courses", paste 2–3 course numbers, Start: a `.txt` downloads with the sections.
- [ ] SIS → any other page (e.g. schedule): "Copy page for AI" works.
- [ ] Popup → "Copy semester plan for AI" lists deadlines from the captured courses.
- [ ] Optional: More options → "Install the video reader…" → install → "Check my installation".

## Updating the test copy
On this computer: run `npm run package`, then in Chrome press ↻ reload on CourseLens (if you loaded `dist/latest/chrome-unpacked`), or in Firefox install `dist/latest/courselens-firefox.xpi` again.

On another device: Make a new zip, unzip it **over the same folder** (replace files), then press the ↻ reload arrow on the CourseLens card in the extensions page. Your saved courses stay.

## Good to know
- Chrome may show a "Disable developer mode extensions" bubble on start. Click away / Cancel; it's only a reminder.
- Each device gives the unpacked extension its own ID. The transcript helper setup page reads it automatically, so install the helper **from that device's** setup page.
- The store version (later) will have a different ID than the test copy; they can be installed side by side. Remove the test copy before handing the device to someone else.
- Want friends to test? Same steps: send them the zip. It's fine for a small pilot; for anything bigger, use the store (an **Unlisted** listing is only visible to people with the link).
