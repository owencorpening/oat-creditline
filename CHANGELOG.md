# Changelog

New entries go under "Unreleased". `bin/release` moves them under the new version.

## Unreleased

- **"Saved" now means both files are there.** CreditLine waits for the image and its `.json` before it says so. Until now it said "Saved" as soon as Chrome had taken the downloads, also when the website refused the image, the disk was full or something else had the folder's name.
- An image that doesn't come, or turns out to be a web page or an empty file, leaves nothing behind, and the message gives the reason. When only the `.json` fails, the message names the image, and the credits list marks it with a button that saves the `.json`.
- If the browser closes in the middle of a save, the next start finishes it, or the credits list says the image wasn't saved.
- The credits list opens when an entry in it is damaged: that one is marked, and the rest is as before. Long lists with several articles open faster.
- Fixed: a WebP image whose address didn't say so was listed as `.jpg`, while its file was called `.webp`.
- Fixed: when writing the credit into an image file failed in an unexpected way, nothing was saved. The image is now saved as it was.

## 2.0.0 (2026-12-31)

CreditLine no longer uses a Google Sheet. Each capture is saved to a folder inside your Downloads, `Downloads/CreditLine` unless you choose another: the image, and beside it a small `.json` file with its source, photographer and license. That file is in the format [Draftsman](https://github.com/owencorpening/Draftsman)'s image folder reads, so answering `~/Downloads/CreditLine` when Draftsman asks where your images are is all the setup.

- No setup: no Apps Script web app, no token, no Google account. The options page has two settings, the folder and the format of a copied credit.
- Nothing is sent anywhere. The extension no longer asks for access to script.google.com, or to a local server.
- File names are `<name>-<6 characters>.<ext>` and `<name>-<6 characters>.json`; the 6 characters come from the image's address, so the image and its record always match, and saving the same image again replaces both instead of making "(1)" copies.
- The `.json` gives the license as a short id (`unsplash`, `pexels`, `pixabay`, `cc-by-sa` with its version and link, `unknown`, ...), the page's title, the photographer and their Unsplash or Pexels profile link when the page shows one, the page, the image's own address and when it was saved. It replaces the `.meta.json`.
- An Unsplash+ image is no longer recorded under the free Unsplash License. It's saved as `unsplash-plus`, after a check that says it needs a subscription. An image on Unsplash that CreditLine can't tell is free is shown to you too.
- When the license is unknown, the toast says so: Draftsman asks you before using that image.
- A right-click saves the largest version the page offers of that image, not the preview you clicked, and on a Wikimedia Commons file page the original file. If the larger file can't be downloaded, the copy on the page is saved and the toast says so.
- After a save, **Copy credit** copies a ready-made credit with its links: "Photo by NAME on Unsplash" (or Pexels, Pixabay), or the title, creator and license elsewhere. Rich text by default; HTML, Markdown and plain text in the options.
- **Credits list:** name the article you're working on, and captures go to its own subfolder. The credits page (right-click the toolbar button) lists what you saved for each article, marks unknown licenses, and exports a CSV. The list stays in this browser.
- **Signed list:** the credits page can export the list as a file that shows if it was changed afterwards, and check one, with a key made in your browser. It shows that the file is unchanged, not who made it or that a license is valid ([details](docs/signed-list.md)). The CSV is as before.
- **Edit a saved credit** on the credits page: title, creator, creator link, license, license link and source page. The row and the CSV say when it was edited, and saving the same image again keeps the edit. Each row also has **Copy credit**, and an edited one can save a corrected `.json`. The CSV has two new columns at the end, "Creator link" and "Edited".
- **Credit inside the image file** (off by default): JPEG and PNG files can carry their creator, title, credit, source page and license link as XMP. The picture is unchanged, and credit already in the file is kept. Turning it on asks for access to websites, which reading the image needs; nothing new is asked for at install.
- The photographer now comes only from the page: the Unsplash and Pexels lookups were part of the web app.
- Your existing Sheet stays in your Drive with its rows; CreditLine just stops writing to it.
- The bookmarklet is retired, with the Apps Script code, the Sheet template and the author's own image watcher (which moved to his tools).
- **Send feedback** on the options page opens a page on owensappliedthinking.com with ways to reach me. When you remove CreditLine, your browser opens a page there that asks why; answering is optional. The extension sends nothing itself, and asks for no new permission.
- **Keyboard and screen readers:** the message after a save no longer takes the focus: Tab still goes to **Copy credit**, then on from where you were. In the check before saving, Tab stays inside, and the focus goes back when it closes. On the credits list, each table has its article's name and each row its file's, and deleting a row moves you to the next one. Errors on both pages belong to their field.
- Fixed: links in small text on the credits list and the options page, and the grey example text in the options, were too faint to read easily.
- **Credit inside the image file** works for WebP too, animated ones included. GIF files are still saved as they are.
- Fixed: now and then a click gave "This page can't be read" on a page that could be, because Chrome's access to it came a moment late. CreditLine tries once more.
- Fixed: on a page without an image or a stated license, the toolbar button asked you to check the credit, and only then said that there was no image. It says so at once.
- Nothing changes in Chrome: `npm run package:firefox` makes a Firefox package from the same files, for trying out. It isn't published.
- Nothing changes in Chrome: `npm run package:edge` makes a package for Edge Add-ons, where four sentences say "Microsoft Edge" instead of "Chrome". It isn't submitted.
- Fixed: the `openssl` commands in [docs/signed-list.md](docs/signed-list.md) said `Verified OK` for a list with rows added after the signature. **If you copied the commands, copy them again.** **Check a signed list** in CreditLine always caught it.
- Signed lists: when the browser lost its key, or the key is damaged, the next export makes a new one and says so, with the old fingerprint. Before, a damaged key could leave the page on "Signing…" for good, and a lost one was replaced without a word. If the key can't be saved, nothing is exported.
- Fixed: when this browser's own key couldn't be read, checking a list said that the list wasn't signed by it.
- Fixed: a long file name ran out of the message after a save. It goes on to the next line.

## 1.2.0 (2026-12-20)

- New icon: a C over a gold credit line, in the toolbar and everywhere else CreditLine appears.
- The extension reads the license a page states, not only Unsplash's, Pexels' and Pixabay's: Wikimedia Commons' license box, schema.org data (Flickr has it), a license link beside the image, a `rel="license"` link and Dublin Core tags. A Creative Commons link becomes its name, like `CC BY-SA 2.0`. License links in a page's head or footer are skipped: on Wikipedia, that's the license of the article's text.
- On any page but those three, a small dialog shows the creator, license and source page before anything is saved, for you to check, correct or cancel. Cancelling saves nothing.
- The `.meta.json` gains `licenseUrl` and `licenseFrom` (where the license was found, or "entered by you") for a license read from the page.
- The bookmarklet does the same: it reads the page's stated license and shows the same check-before-saving dialog off the three stock sites. Rebuild it (`npm run deploy`) and re-paste it to get this.
- The `.meta.json` record is saved beside each image by default, so an image and where it came from travel together. That includes installs where the option was never changed; turn it off in the options to stop it.
- `.meta.json`: a license CreditLine can't tell is written as `"license": "unknown"`, with a `licenseReason` saying why, instead of `MANUAL CHECK REQUIRED`. The page (`url`) and the image's own address (`imageSrc`) stay, so the original can be followed back. The Sheet keeps its wording, and so does `license.txt` from the watcher. Both the extension and the bookmarklet do this.

## 1.1.0

New name: Image Attribution Logger is now CreditLine. Nothing else changes: your settings, your web app link and your Sheet keep working.

- The extension, its options page and the release download (`creditline-<version>.zip`) use the new name
- The GitHub repository moved to owencorpening/oat-creditline; old links redirect

## 1.0.1 (2026-11-29)

Fixes from the first real-world tests.

- Photographer: Unsplash photo pages now give the photographer's name instead of UNKNOWN
- Search grids: right-clicking a photo on a search or collection grid logs that photo (its own name, link and credit), not the search page. When the grid shows no credit on the card, the credit comes from the photo's own page
- Token: pasting a whole `SECRET_TOKEN=…` line, or the token in quotes, now saves just the token
- A log your web app rejects no longer downloads the image or its `.meta.json`

## 1.0.0 (2026-11-29)

First release of the Chrome extension.

- Right-click an image → **Log this image**, or click the toolbar button to log the page's main image
- Sends the capture to your own Apps Script web app (Code.gs), which writes the row to your own Google Sheet
- Shows the real result: a rejected token or an unreachable web app is reported, not hidden
- Downloads the image, named like its Sheet row, with an optional `.meta.json` provenance file
- Names each stock site's own license: Unsplash License, Pexels License, Pixabay Content License

Install from the Chrome Web Store, or load `extension/` unpacked. Setup: see the README.
