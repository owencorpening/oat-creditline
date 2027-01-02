<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/banner/creditline-readme-1280x320-dark.png">
  <img src="brand/banner/creditline-readme-1280x320.png" alt="CreditLine: Save any image with its source, photographer and license." width="100%">
</picture>

# CreditLine

Formerly Image Attribution Logger.

[![release](https://img.shields.io/github/v/release/owencorpening/oat-creditline)](https://github.com/owencorpening/oat-creditline/releases/latest) [![tests](https://img.shields.io/github/actions/workflow/status/owencorpening/oat-creditline/test.yml?label=tests)](https://github.com/owencorpening/oat-creditline/actions/workflows/test.yml) [![license](https://img.shields.io/github/license/owencorpening/oat-creditline)](LICENSE) [![status](https://img.shields.io/badge/status-stable-green)](https://github.com/owencorpening/oat-creditline)

**Stop leaving images out of your articles because you forgot where you found them.**

Draftsman's browser companion: a free Chrome extension. Right-click an image to save it with where it came from, who took it and its license, ready for [Draftsman](https://github.com/owencorpening/Draftsman) to place in an article with a proper credit.

- **One click**, about two seconds per image, on single photo pages and on search grids
- **Nothing to set up**: no account, no server, no key
- **Private**: it reads only the page you click on and saves only to your own Downloads folder; nothing is sent anywhere
- **Honest about licenses**: the stock site's own license on Unsplash, Pexels and Pixabay; elsewhere, what the page states, shown to you to check before anything is saved; and "unknown" when nobody can tell

Built for Substack writers, bloggers and other writers who want proper credit lines without manual tracking.

**[Download the latest release](https://github.com/owencorpening/oat-creditline/releases/latest)** (Chrome Web Store listing coming)

- Support and questions: [GitHub issues](https://github.com/owencorpening/oat-creditline/issues)
- Privacy policy: [PRIVACY.md](PRIVACY.md)

What it's for, in three cases: [docs/use-cases.md](docs/use-cases.md).

## How it works

```text
[Right-click an image → Log this image]
       ↓ reads the photo's title, page, photographer, license and image address
[You check it]  (only off Unsplash, Pexels and Pixabay)
       ↓
~/Downloads/CreditLine/
    harborLightAtDusk-3f9a1c.jpg
    harborLightAtDusk-3f9a1c.json   ← its source, photographer and license
       ↓
[Draftsman]  places the image in your article, with its credit
```

1. **The extension** reads the clicked photo: on a search grid, that photo's own name, link and credit; on a photo page, the page's title, address, photographer (and on Unsplash and Pexels, their profile link) and best image
2. **The size**: a right-click saves the largest version the page itself offers of that image (its `srcset` or `<picture>`), and on a Wikimedia Commons file page the original file. If CreditLine can't be sure it's the same picture, or the larger file won't download, it saves the copy you clicked. It never makes up an address, and it leaves Unsplash+ previews as they are
3. **The license**: on Unsplash, Pexels and Pixabay it's the site's own license. An Unsplash+ image needs a subscription, so it's shown to you to check first, and so is an image on Unsplash that CreditLine can't tell is free. On any other page, the extension reads what the page states (Wikimedia Commons' license box, schema.org data, a license link beside the image such as Flickr's, a `rel="license"` link, Dublin Core tags) and **shows it to you before anything is saved**: the creator, the license and the source page, which you can correct, or cancel. A license link in the page's head or footer is skipped, since that's the license of the site's text (Wikipedia's). If the page states none and you type none, it's saved as `unknown`
4. **Saving**: Chrome saves the image, then its record, into `Downloads/CreditLine/` (or the folder you choose in the options)
5. **A toast** on the page, once both files are there, says where they went, with the file name, photographer and license. When the license is unknown, it says Draftsman will ask you before using that image. **Copy credit** on the toast copies a credit to paste under the image (by keyboard: Tab, then Enter; Escape closes the toast)

## Install

1. Download `creditline-<version>.zip` from the [latest release](https://github.com/owencorpening/oat-creditline/releases/latest) and unzip it
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**
3. **Load unpacked** → pick the unzipped folder

That's all: there's nothing to set up. Once it's on the Chrome Web Store, installing from there replaces these steps.

## Using it

1. Open an image page or a search grid (Unsplash, Pexels, Pixabay or any page with an image)
2. Right-click the photo → **Log this image**, or click the toolbar button to save the page's main image
3. Off the three stock sites, check the creator, license and source page it found, then **Save**
4. The image and its `.json` land in `Downloads/CreditLine/`

To save somewhere else inside Downloads, open the extension's options (right-click its toolbar icon → **Options**) and change **Folder inside Downloads**. Chrome only lets an extension save inside your Downloads folder.

### A credits list for each article

Right-click the toolbar button → **Credits list and current article** (also linked from the options).

- **Current article:** name the one you're working on, and new captures go to a folder with that name, such as `Downloads/CreditLine/Water Part XI/`. The name is cleaned to letters, numbers, spaces, `-`, `_` and `.`. With no article, files go where they always did.
- **The list** shows every capture by article, with its creator, license, source and date. Unknown licenses are marked, and you can show only those. Saving the same image again in an article updates its row.
- **Edit** corrects a saved credit: title, creator, creator link, license, license link and source page. The row then says when it was edited. Saving the same image again in that article keeps your edit, and puts it in the new files too.
- **Copy credit** on a row copies it in the format you chose in the options.
- **Save corrected .json** appears on an edited row. Editing changes only the list, not the `.json` beside the image or a credit already written into the image file. This button downloads a corrected `.json` over the old one; if you've moved the image, move the new file beside it.
- **Export CSV** saves one article or everything, for LibreOffice, Google Sheets or Excel. A cell that starts with `=`, `+`, `-` or `@` gets an apostrophe in front, so it can't run as a formula.
- **Export signed list** saves the same rows as a `.json` file that shows if anyone changed it afterwards, and **Check a signed list** tells you, without a network. The key is made in this browser and can't be taken out of it; removing the extension deletes it. A list that checks out hasn't changed since a browser with that key exported it. It doesn't show who that was, that the time is right or that a license is valid. [What exactly is signed, and how to check it with `openssl`](docs/signed-list.md)
- **Deleting** a row or the whole list never touches your saved files.

Only captures made with this version are listed; earlier files aren't read.

### Copying the credit

**Copy credit** gives you, with links:

- on Unsplash, Pexels and Pixabay: Photo by Ann Lee on Unsplash
- anywhere else: Harbor at dusk by Ann Lee, CC BY 4.0

A photographer the page doesn't show is left out. When the license is unknown the button says so, and the credit names no license. It's copied as rich text, which pastes with its links into Substack, Google Docs or Word; the options page also has HTML, Markdown and plain text.

## Where captures go

Each capture is two files in `Downloads/CreditLine/`:

- `<name>-<6 characters>.<ext>`: the image. The name comes from the page's title; the 6 characters come from the image's address, so saving the same image again replaces both files instead of making "(1)" copies
- `<name>-<6 characters>.json`: its record

```json
{
  "license": "unsplash",
  "title": "Harbor light at dusk",
  "creator": "Ann Lee",
  "creatorUrl": "https://unsplash.com/@annlee",
  "sourceUrl": "https://unsplash.com/photos/harbor-light-abc123",
  "imageUrl": "https://images.unsplash.com/photo-123",
  "capturedAt": "2027-01-20T15:04:05.000Z",
  "capturedWith": "CreditLine 2.0.0"
}
```

- `license`: `unsplash`, `pexels` or `pixabay` on those sites; `unsplash-plus` for an Unsplash+ image, which Draftsman won't place; a Creative Commons license read from the page as `cc-by`, `cc-by-sa`, `cc0` and so on, with `licenseVersion` and `licenseUrl`; `unknown` when nobody could tell; or the words you typed in the check
- `creator` and `creatorUrl` are left out when the page doesn't show them
- `imageUrl` is the address of the file that was saved; it, `capturedAt` and `capturedWith` are for you; Draftsman doesn't need them

You can edit a record by hand, for example to set the license to `own`, `cc0` or `cc-by` when you know better.

### Writing the credit into the image file

Off by default. In the options, tick **Also write the credit into the image file**, and saved JPEG, PNG and WebP files carry the credit themselves, so it survives if the image is moved or renamed. It's written as XMP, which photo apps and ExifTool read:

| Field | What |
| --- | --- |
| `dc:creator` | The photographer |
| `dc:title` | The page's title |
| `photoshop:Credit` | The credit line, such as "Photo by Ann Lee on Unsplash" |
| `dc:source` | The source page |
| `xmpRights:WebStatement` | The license's page |

- **The picture isn't changed.** Its data is copied as it is, never saved again.
- **What the file already says wins.** A creator or copyright already in it, as XMP, IPTC or EXIF, is kept and ours is left out.
- **Nothing is guessed.** An unknown creator or license is left out. An image that may be from Unsplash+ never gets the free license's link.
- **Some files are saved as they are,** and the toast says so: GIF, anything over 10 MB, damaged files, files with metadata that can't be changed safely, and signed ones (Content Credentials), where a change would break the signature.
- **It needs site access.** Images are often hosted on another site than the page, so turning this on makes Chrome ask to let CreditLine read data on all websites. It's used only to read the image you're saving, without your cookies. Say no, or take it away later, and the option turns itself off; saving works as before.

### With Draftsman

Draftsman's local image folder reads these files as they are. When it asks where your images are, answer `~/Downloads/CreditLine`. It places an image with its credit, and one whose license is `unknown` only after you say yes to that image. It also looks in subfolders, two levels deep, so it finds captures saved for an article.

## Accessibility

Checked in a real Chromium (`npm run test:chrome`), on the credits list, the options page, the toast and the check before saving:

- **Keyboard:** every control on both pages is reached with Tab, in the order you see it, with a visible outline. Tab stays inside the check before saving, Escape closes it, and the focus goes back to where it was. After you delete a row, the focus goes to the next one.
- **The toast** never takes the focus. The first Tab goes to **Copy credit**, unless you're in a text field; the next one goes on from where you were.
- **Names:** controls, tables and dialogs have one, and errors belong to their field. The toast's words are put in its status area once.
- **Contrast:** text has at least 4.5:1, in light and dark.

**No screen reader was used**, only what Chromium passes on to one. Chrome's own menu, its permission question and its "Delete?" box weren't checked, and neither was zoom.

## Security and privacy

- CreditLine asks for no access to any website when you install it: it reads the tab you click in (`activeTab`), and nothing else. Only the option to write the credit into image files asks for more, when you turn it on
- It has no server and sends nothing; its settings (the folder, the current article and the credit's format), the credits list and the key for signed lists stay in this browser. **Copy credit** writes to your clipboard and never reads it
- Treat the saved `.json` files like any download: they hold the addresses of the pages you saved images from

## Permissions and why

| Permission | Used for |
| --- | --- |
| `contextMenus` | The "Log this image" menu items, and the credits list on the toolbar button's menu |
| `activeTab`, `scripting` | Reading the title, photographer, license and image address of the tab you clicked in, and showing the check and the result there |
| `downloads` | Saving the image and its `.json` |
| Access to `https` sites (optional) | Asked for only if you turn on writing the credit into image files: reading the image you're saving from the site that hosts it |
| `storage` | Keeping your settings and the credits list in this browser |

## Alternatives

- For an occasional image, copy the credit line by hand: Unsplash suggests one on each photo, and neither Unsplash nor Pexels requires credit.
- To keep a spreadsheet of pages and image links in columns you design, Add to Sheets does that with a Google sign-in.

See [docs/competitors.md](docs/competitors.md) for a sourced comparison.

## Development

```bash
npm ci
npm test                  # Jest: the capture helpers, the page readers and the extension's service worker
npm run test:chrome       # the packed extension in a real Chromium; once before: npx playwright install chromium
npm run package:extension # writes dist/creditline-<version>.zip
npm run package:firefox   # the same, then dist/creditline-<version>-firefox.zip
npm run package:edge      # dist/creditline-<version>-edge.zip, for Edge Add-ons; leaves the Chrome zip alone
npm run test:edge-package # that package in the same Chromium, not in Edge
npm run lint:firefox      # Mozilla's checks on that package
npm run test:firefox      # that package in a headless Firefox
```

`npm run test:chrome` clicks the toolbar button on small local copies of the sites' pages and checks the files it saves, the copied credit, the credits list, both exports, the settings and [accessibility](#accessibility). No window opens, no site is visited, and it uses a temporary profile and Downloads folder. It needs `openssl`, `zip` and `unzip`. It can't click Chrome's own right-click menu or answer its permission question; [the checklist](docs/store/checklist.md) says what's left to check by hand.

CreditLine also works in Firefox, from a package made from the same files. It isn't published: [docs/firefox-port.md](docs/firefox-port.md) says what works, what differs and what wasn't checked. `npm run test:firefox` does use Firefox's own right-click menu.

For Microsoft Edge, [docs/store/edge/](docs/store/edge/checklist.md) has the store text, the privacy answers and the steps. Nothing is submitted, and nobody has tried CreditLine in Edge yet.

The Chrome Web Store listing video is recorded and rendered by `tools/record-listing.mjs` and `tools/render-listing-video.sh`; see [docs/listing-video/](docs/listing-video/recording-steps.md).

Until 2.0, CreditLine wrote each capture to a Google Sheet through an Apps Script web app, and had a bookmarklet version. Both are retired; they are in the git history up to v1.2.0.

## Releasing

For the maintainer. Entries for the next version go under "Unreleased" in `CHANGELOG.md`. Then:

```bash
bin/release 2.0.0 --dry-run   # try it: nothing is committed, pushed or merged
bin/release 2.0.0
```

It refuses to start with uncommitted changes, off `master`, or if the version is already tagged. Then it sets the version, dates the changelog entry, writes `RELEASE_NOTES.md` from it, runs the tests, builds the store zip into `dist/`, checks what's inside and that the name and short description fit the store's limits, and merges the bump through a pull request. It works in a temporary copy, so if anything fails, your checkout is as it was. If it stops after the pull request is open, run it again and it carries on.

It never pushes a tag or uploads anything. It ends with a numbered list of the steps that are yours: the tests in Chrome, the tag, and the Chrome Web Store upload with the text for each field.

---

<sub>**AN OAT TOOL** from [Owen's Applied Thinking](https://owensappliedthinking.com/): *Where reasoning meets the real world.*</sub>
