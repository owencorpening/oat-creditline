# Firefox port

Researched, built and tried on 2026-12-25, on version 2.0.0; more was tried on 2026-12-27. Nothing was submitted and no
Mozilla account was made.

## Where it stands: ready to submit

The package is built, passes Mozilla's checks with no errors or warnings, and works in Firefox
153 and 162 on local pages. `extension/` didn't change. What's left is Owen's:
[the steps](#owens-steps-to-submit).

| Command | What it does |
| :--- | :--- |
| `npm run package:firefox` | Makes the Chrome zip as before, then `dist/creditline-<version>-firefox.zip` from it |
| `npm run lint:firefox` | Mozilla's checks, `web-ext` 10.10.0. Make the package first |
| `npm run test:firefox` | Makes the package and tries it in a headless Firefox with a temporary profile, on local pages. `FIREFOX_PATH` picks another Firefox. About a minute |

GitHub Actions makes and lints the package, but doesn't start Firefox.

## What the extension uses, and what Firefox does with it

From MDN and its compatibility data, read 2026-12-25. "Tried" means in the test above.

| Used for | Browser feature | In Firefox | Tried |
| :--- | :--- | :--- | :--- |
| Background script | `background.service_worker`, `importScripts` | **Not supported.** Firefox has [`background.scripts`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background): a page, closed when idle | Yes, changed |
| Saving the files | `downloads.download` with a folder, `overwrite` and `saveAs: false` | Since 47. **Refuses `data:` addresses** ("Access denied for URL data:"); MDN doesn't mention that | Yes, changed |
| Checking a larger version | `downloads.search`, `onChanged`, `cancel`, `removeFile`, `erase` | Since 47 or 48 | Yes |
| Right-click menu | `contextMenus`, made in `onInstalled` | Another name for `menus`. Kept when the background page closes | Yes |
| The toolbar button's own menu | `contexts: ['action']` | Since 109 | Yes |
| Reading the page, the message and the form | `scripting.executeScript` with a function, `activeTab` | Since 102. Waits for a promise, as Chrome does | Yes |
| Toolbar button | `action.onClicked`, badge, title | Since 109 | Click yes; badge and title no |
| Copy credit | `navigator.clipboard.write`, `ClipboardItem` | Since 127, right after a click | Yes |
| Credits list and settings | `storage.local`, `storage.onChanged`, `navigator.locks` | Since 45, 45 and 96 | Yes |
| Signed list | Ed25519 in `crypto.subtle`, a key in IndexedDB | Since 129 | Export yes, checking no |
| Credit inside the image | `optional_host_permissions`, `permissions.request` | Since 128. Only after a real click, which is how it's written | Yes |

## What changes in the package

`scripts/package-firefox.sh` starts from the Chrome zip and changes only this:

| What | Why |
| :--- | :--- |
| `background.scripts` instead of a service worker | Firefox has no service worker for extensions |
| One more file, `firefox.js` (from `firefox/first.js`), loaded first | Turns a `data:` address into a `blob:` one before a download. Keeps the background page open while a capture is under way. Without it no record is saved, and a form left open longer than 30 seconds saves nothing: both were tried |
| An add-on ID, `creditline@owensappliedthinking.com` | [Required for Manifest V3](https://extensionworkshop.com/documentation/develop/extensions-and-the-add-on-id/) |
| `data_collection_permissions: { "required": ["none"] }` | [Required for new extensions](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/). "None" is true: nothing is sent anywhere |
| `strict_min_version: "153.0"` | See below |
| Four sentences that say "Chrome" | They say "Firefox". The packaging stops if one of them is reworded in `extension/` |

The ID has to look like an email address but needn't be one. It can be changed until the first
upload, in `scripts/package-firefox.sh` and `tests/firefox/browser.js`, and never after.

### Why 153 is the oldest version

It is the oldest that Mozilla still updates on current systems (the present long-term release),
and all tests pass in 153.0 ESR. By MDN the features above would allow 129, and the data line
140. The package was also installed in 142 and 143, but the test can't use the menus of versions
that old, so nothing more is known there. Lint warns about anything below 142.

## Tried in Firefox 153.0 ESR and 162.0

Right-click **Log this image** in Firefox's own menu: the image and its record are saved, the
credit is copied as rich and plain text, and the image is in the credits list. Saving again
replaces both files. Also: **Log this page's image**, the toolbar button, the larger version of
an image in a grid, that version missing, the form left open longer than Firefox keeps an idle
page, the menu after the background page has closed, a page without an image, another folder,
the credit written into a JPEG and a PNG, Copy credit in the list, the CSV and the signed list.

Added on 2026-12-27, in the same two versions. Nothing had to be fixed:

- **Credits list and current article** in the toolbar button's own menu opens the list, and
  saves nothing.
- With "Always ask you where to save files" on, the files are saved without a question.
- An image over 10 MB is saved as it is, and the message says so. Just under 10 MB, the credit
  is written into it.
- WebP, still and animated: the credit is in the file, and Firefox shows the same picture.
  A GIF is saved as it is, and the message says so.
- Private windows: the menu isn't there until CreditLine is allowed in them, and then saving works.

## Differences from Chrome

- Firefox puts the button in its Extensions panel (the puzzle piece). People can pin it.
- Firefox opens its downloads panel when a file is saved. A setting of Firefox turns that off.
- The question for site access reads "access your data for all websites".
- CreditLine doesn't run in private windows until someone allows it in Firefox's add-on settings.
  What is saved from one stays, as anywhere: the files, the row in the credits list, and the
  entries in Firefox's ordinary downloads list.

## Not checked

These need a person, a real site or another computer:

- Real Unsplash, Pexels, Pixabay, Wikimedia Commons or Flickr pages in Firefox. The test uses
  small copies of two of the layouts, and nothing in it may leave the computer.
- Firefox's question for site access: the test's profile answers yes by itself. See it once by
  hand, in step 2 below.
- The switch for private windows in Firefox's add-on settings: the test sets what it sets.
- Windows, macOS and Android. Leave Android out: it has no right-click menu for this.
- Edge and Safari, which this port doesn't cover.

## Owen's steps to submit

After [Mozilla's guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/):

1. Decide whether to publish, and whether the ID above is the one to keep.
2. Try it by hand: `npm run package:firefox`, then in Firefox open
   `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, and pick the
   `-firefox.zip`. Save an image on Unsplash and one on Wikimedia Commons, turn on "Also write
   the credit into the image file", and look at the button's right-click menu. It goes away when
   Firefox closes.
3. Sign in to the [Developer Hub](https://addons.mozilla.org/developers/) with a Mozilla account.
   Choose **Submit a New Add-on**, then **On this site**.
4. Upload `dist/creditline-<version>-firefox.zip`. It runs the same checks as the lint.
5. Platforms: desktop Firefox only.
6. Source code: not needed. Nothing is minified or built.
7. The listing: take the text from [store/listing.md](store/listing.md) and change "Chrome" to
   "Firefox". Firefox's summary may have 250 characters, so the short description fits. License:
   MIT. [PRIVACY.md](../PRIVACY.md) speaks only of Chrome, so it needs a line about Firefox
   first. Screenshots: new ones, taken in Firefox.
8. Notes for reviewers: "No account needed. Right-click any image and choose Log this image. The
   files are in Downloads/CreditLine."

Each release after that means one more upload.
