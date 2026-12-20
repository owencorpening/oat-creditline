# CreditLine 1.2.0

- New icon: a C over a gold credit line, in the toolbar and everywhere else CreditLine appears.
- The extension reads the license a page states, not only Unsplash's, Pexels' and Pixabay's: Wikimedia Commons' license box, schema.org data (Flickr has it), a license link beside the image, a `rel="license"` link and Dublin Core tags. A Creative Commons link becomes its name, like `CC BY-SA 2.0`. License links in a page's head or footer are skipped: on Wikipedia, that's the license of the article's text.
- On any page but those three, a small dialog shows the creator, license and source page before anything is saved, for you to check, correct or cancel. Cancelling saves nothing.
- The `.meta.json` gains `licenseUrl` and `licenseFrom` (where the license was found, or "entered by you") for a license read from the page.
- The bookmarklet does the same: it reads the page's stated license and shows the same check-before-saving dialog off the three stock sites. Rebuild it (`npm run deploy`) and re-paste it to get this.
- The `.meta.json` record is saved beside each image by default, so an image and where it came from travel together. That includes installs where the option was never changed; turn it off in the options to stop it.
- `.meta.json`: a license CreditLine can't tell is written as `"license": "unknown"`, with a `licenseReason` saying why, instead of `MANUAL CHECK REQUIRED`. The page (`url`) and the image's own address (`imageSrc`) stay, so the original can be followed back. The Sheet keeps its wording, and so does `license.txt` from the watcher. Both the extension and the bookmarklet do this.

# CreditLine 1.1.0

New name: Image Attribution Logger is now CreditLine. Nothing else changes: your settings, your web app link and your Sheet keep working.

- The extension, its options page and the release download (`creditline-<version>.zip`) use the new name
- The GitHub repository moved to owencorpening/oat-creditline; old links redirect

## 1.0.1

Fixes from the first real-world tests.

- Photographer: Unsplash photo pages now give the photographer's name instead of UNKNOWN
- Search grids: right-clicking a photo on a search or collection grid logs that photo (its own name, link and credit), not the search page. When the grid shows no credit on the card, the credit comes from the photo's own page
- Token: pasting a whole `SECRET_TOKEN=…` line, or the token in quotes, now saves just the token
- A log your web app rejects no longer downloads the image or its `.meta.json`

## 1.0.0

First release of the Chrome extension.

- Right-click an image → **Log this image**, or click the toolbar button to log the page's main image
- Sends the capture to your own Apps Script web app (Code.gs), which writes the row to your own Google Sheet
- Shows the real result: a rejected token or an unreachable web app is reported, not hidden
- Downloads the image, named like its Sheet row, with an optional `.meta.json` provenance file
- Names each stock site's own license: Unsplash License, Pexels License, Pixabay Content License

Install from the Chrome Web Store, or load `extension/` unpacked. Setup: see the README.
