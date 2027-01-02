# CLAUDE.md — oat-creditline

## Status
- **State:** 2.0.0 on master, not tagged or released. The Google Sheet, the Apps Script web app and the bookmarklet are gone (Dec 23, per the Dec 20 "CreditLine into Draftsman" plan). The store still has 1.0.1.
- **Next action:** Owen works through docs/store/checklist.md: run `bin/release 2.0.0`, test the zip in Chrome, make screenshots, push the tag, upload to the existing Chrome Web Store item. The tiles in brand/exports are redrawn for 2.0 (issue #42); the video can follow.
- **Last updated:** 2026-12-23

## What this repo is

CreditLine, Draftsman's browser companion: a Chrome MV3 extension in `extension/`. Right-click an image → it saves the image and a `.json` sidecar (license, title, creator, creatorUrl, sourceUrl, imageUrl, capturedAt, capturedWith) into `Downloads/<folder>/` (default `CreditLine`), named `<camelName>-<6 hex of SHA-256 of the image URL>.<ext>` / `.json`. Draftsman's local folder source reads that format. No server, no host permissions at install, nothing sent anywhere.

## Key files

| File | Purpose |
| ---- | ------- |
| `extension/capture.js` | Pure helpers (no chrome.*): capture, license ids, sidecar, folder, file names. Loaded by the service worker and by Jest |
| `extension/embed.js` | Pure byte functions that write the credit into a JPEG, PNG or WebP as XMP (option, off by default, needs the optional `https://*/*`). Anything damaged or unfamiliar is refused, and the original is saved |
| `extension/background.js` | Service worker: menus, `scrapePage` and `reviewCredit` (run in the page, self-contained), saving, the toast. A save is noted in `saving` (chrome.storage) until both files have arrived; what is left there when the worker starts was interrupted, and `finishJob` settles it |
| `extension/options.*` | Settings: folder inside Downloads, format of a copied credit |
| `extension/credits.*` | The credits list: current article (a subfolder), captures by article, editing a row, CSV export. An edited row (`editedAt`) wins over the page when the image is saved again (`withEdit`). Writes go through `IAL.withList` (a lock shared with the worker). One `credit:<article>/<hash>` key per row in chrome.storage.local, so saves at the same moment can't lose one |
| `extension/signed.js` | Signed list: key pair in IndexedDB (private half not extractable), `signList`, `checkList`. The format is fixed by docs/signed-list.md, and a test runs the commands there: a change to the layout needs a new format number |
| `CHANGELOG.md` | New entries go here, under "Unreleased". `RELEASE_NOTES.md` is written from it by bin/release; don't edit that |
| `bin/release` | Everything in a release up to the tag and the store upload, which are Owen's (README, "Releasing"). A new file that ships is added to `ZIP_FILES` there and to scripts/package-extension.sh. The lower half is the same in cheatsheets-vscode and riffkit; change the three together |
| `scripts/package-extension.sh` | Store zip, `dist/creditline-<version>.zip`; the same files give the same zip, byte for byte |
| `scripts/package-firefox.sh`, `firefox/first.js` | The Firefox package, made from the store zip: another manifest, one more script, four sentences. Not published. Why each change: `docs/firefox-port.md` |
| `scripts/package-edge.sh` | The Edge Add-ons package: four sentences say "Microsoft Edge" instead of "Chrome". Not submitted |
| `docs/store/listing.md`, `docs/store/checklist.md` | The store listing's text, and Owen's upload steps |
| `docs/store/edge/` | The same for Edge Add-ons. No text there may name another browser; `tests/edge-listing.test.js` checks it. A permission added to the manifest needs a reason there too |
| `tools/record-listing.mjs`, `tools/render-listing-video.sh` | The store listing video (docs/listing-video/) |

## Commands

```bash
npm ci
npm test
npm run test:release  # bin/release in throwaway clones, with stand-ins for GitHub and npm (tests/release.test.sh); CI runs it too
npm run test:chrome   # the packed extension in a real Chromium (tests/chrome/: extension.js, then accessibility.js); CI runs it too
npm run test:firefox  # the Firefox package in a headless Firefox (tests/firefox/); not in CI
npm run package:extension
```

## Moved out

Owen's own image watcher (`watch-images.py`, `image-watch.service`) and `file-images` moved to `oat-tools/tools/image-pipeline/` on Dec 23, reading `~/Downloads/CreditLine`. Code.gs, the Sheet template and the bookmarklet were deleted; they're in the history up to v1.2.0. The deployed Apps Script web app and Owen's Sheet still exist in his Google account; nothing here writes to them.
