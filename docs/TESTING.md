# Test HTU Bridge on another device (free, no store account)

Chrome, Brave and Edge can run an extension straight from a folder ("unpacked") in Developer mode. No store account, no fee, and it works fully, including your sign-in.

## On your computer: make the test file
```
npm run package
```
This makes `dist/htu-bridge-<version>.zip`. Send that zip to the other device (USB stick, Google Drive, WhatsApp to yourself…).

## On the other device (Chrome, Brave or Edge, on Windows, Mac or Linux)
1. **Unzip** it into a folder that will stay put, e.g. `Documents\HTU Bridge`. Don't delete the folder later: the browser runs the extension from it.
2. Open the extensions page:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
3. Turn on **Developer mode** (switch at the top right; in Edge it's on the left).
4. Click **Load unpacked** and pick the unzipped folder (the one that has `manifest.json` directly inside it).
5. Pin it: puzzle-piece icon in the toolbar → pin **HTU Bridge**.

## What to test (about 15 minutes)
- [ ] Popup opens anywhere and shows "Open your HTU eLearning".
- [ ] Sign in to eLearning, open a course: the capture starts and the % climbs.
- [ ] "Copy course for AI" → paste into your AI: the file starts with the prompt and the **Criteria target** table (if the course has a brief).
- [ ] Ask the AI for option 3 "Face the Examiner" with a short draft: you get a verdict per criterion.
- [ ] SIS → course list (`Classes.aspx`), pick 2025 / First, open "Search many courses", paste 2–3 course numbers, Start: a `.txt` downloads with the sections.
- [ ] SIS → any other page (e.g. schedule): "Copy page for AI" works.
- [ ] Popup → "Copy semester plan for AI" lists deadlines from the captured courses.
- [ ] Optional: More options → "Transcript helper setup…" → install → "Check my installation".

## Updating the test copy
Make a new zip, unzip it **over the same folder** (replace files), then press the ↻ reload arrow on the HTU Bridge card in the extensions page. Your saved courses stay.

## Good to know
- Chrome may show a "Disable developer mode extensions" bubble on start. Click away / Cancel; it's only a reminder.
- Each device gives the unpacked extension its own ID. The transcript helper setup page reads it automatically, so install the helper **from that device's** setup page.
- The store version (later) will have a different ID than the test copy; they can be installed side by side. Remove the test copy before handing the device to someone else.
- Want friends to test? Same steps: send them the zip. It's fine for a small pilot; for anything bigger, use the store (an **Unlisted** listing is only visible to people with the link).
