# CreditLine 2.0.0

<!-- bin/release writes this file from CHANGELOG.md. Do not edit it: add entries to CHANGELOG.md. -->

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
