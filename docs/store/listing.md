# CreditLine 2.0.0: Chrome Web Store listing text

A full replacement for the text on the live item, which is still 1.0.1. The repo
holds no copy of the live text, so nothing here is an edit of it: clear each
field in the dashboard and paste the block below. The steps are in
[checklist.md](checklist.md).

Chrome's docs were read on 2026-12-23. The limits they publish:

| Field | Limit | Source |
| --- | --- | --- |
| Name | 75 characters | [Manifest: name](https://developer.chrome.com/docs/extensions/reference/manifest/name) |
| Short description | 132 characters, plain text | [Manifest: description](https://developer.chrome.com/docs/extensions/reference/manifest/description), [Creating a great listing page](https://developer.chrome.com/docs/webstore/best-listing) |
| Full description, single purpose, permission justifications | No number found in the docs; trust the dashboard's own counter | [Listing information](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [Privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) |

## Store listing tab

### Name

From `name` in the manifest, so it changes with the zip (1.0.1 was "Image
Attribution Logger"). 10 characters.

```text
CreditLine
```

### Short description

From `description` in the manifest, word for word. 126 characters.

```text
Right-click any image to save it with its source, photographer and license, ready for Draftsman to place with a proper credit.
```

### Full description

```text
CreditLine saves an image together with where it came from, who made it and its license, so you can credit it properly when you publish.

Right-click a photo and choose "Log this image". CreditLine saves two files to a folder in your Downloads: the image, and a small .json record beside it with the title, creator, license, source page and date.

What it does
- On Unsplash, Pexels and Pixabay, it records the site's own license and the photographer's name when the page shows it.
- On other sites, it looks for a license stated on the page, such as the license box on Wikimedia Commons. It then shows you the creator, license and source page to correct or cancel before saving.
- When no license is found and you don't enter one, it records the license as "unknown" instead of guessing.
- On a search grid, it records the photo you clicked, not the search page.
- The toolbar button saves the page's main image.
- If you turn it on, the credit is also written into the saved JPEG, PNG or WebP file itself.
- A credits list shows what you saved for each article, marks unknown licenses, and exports to a CSV file. It is stored only in this browser.

Getting started
There is nothing to set up. Files go to Downloads/CreditLine; you can choose another folder inside Downloads in the options.

With Draftsman
The records are in the format Draftsman, a separate tool for preparing articles, reads from an image folder. You can also open them in any text editor and use CreditLine on its own.

Good to know
- A right-click saves the largest version the page offers of that image, which on a search grid can still be smaller than the original.
- Page details can be missing or wrong. Check the license before you publish.
- Chrome doesn't let extensions read some pages, such as its own settings pages.

Privacy
CreditLine reads a page only when you use it there. It has no account, analytics or server, and sends nothing to the developer. The image is downloaded from the site that hosts it, and on some search grids CreditLine opens the photo's own page on the same site to find the photographer's name. If you remove it, your browser opens a page on my website that asks why. Answering is optional, and the page's address says nothing about you.
```

### Category

**Art & Design**. Chrome describes it as "tools for viewing, editing,
organizing, and sharing images and photos"
([category list](https://developer.chrome.com/docs/webstore/best-practices)).
The runner-up is Workflow & Planning, if you'd rather sit with writing tools.

### Language and links

| Field | Value |
| --- | --- |
| Language | English |
| Homepage URL | `https://github.com/owencorpening/oat-creditline` |
| Support URL | `https://github.com/owencorpening/oat-creditline/issues` |
| Mature content | No |

## Privacy practices tab

### Single purpose

```text
Save an image the user chooses to their Downloads folder, together with a record of its source, creator and license, so they can credit it correctly.
```

### Permission justifications

One for each entry in `permissions`, and one for the optional site access. The
manifest has no required host permissions and no content scripts.

`contextMenus`

```text
Adds the right-click items that start a save: "Log this image" on an image and "Log this page's image" elsewhere on a page. Also adds an item to the toolbar button's own menu that opens the credits list.
```

`storage`

```text
Keeps the extension's settings (the folder inside Downloads, the current article's name, the format of a copied credit and whether to write credits into image files) and the user's credits list in chrome.storage.local on the user's computer. The list holds the title, creator, creator link, license, page address, image address, file name and dates of each image the user saved. The user can edit or delete any of it.
```

`activeTab`

```text
Gives access to the current tab only after the user clicks a CreditLine menu item or its toolbar button. It is used to read that page's title, address, image address, creator and license. No site access is requested at install.
```

`scripting`

```text
Runs functions packaged with the extension in the tab the user clicked in. They read the image's details, show the form for checking the credit before saving, and show the result message. No remote code is run.
```

`downloads`

```text
Saves two files to a folder inside the user's Downloads: the chosen image and a .json record of its source, creator and license. The extension doesn't read or change the user's other downloads.
```

Host permission, optional: `https://*/*`

```text
Requested only when the user turns on "Also write the credit into the image file", which is off by default. The extension then fetches the one image the user is saving, from whichever site hosts it, and adds its creator, source and license to the file saved on the user's computer. Images are often hosted on a different site from the page, and the user can save from any site, so no shorter list of sites would work. It is not used to read pages. Turning the option off removes the access, and saving works without it.
```

**For Owen:** Chrome may review an extension that can ask for every site more
closely, even though it is optional. If 2.0.0 should go through review without
it, leave this feature for the next version.

### Remote code

**No, I am not using remote code.** Every script is in the zip; the functions run
in the page are passed from `background.js`, and nothing is fetched and executed.

### Data use

"We collect nothing" is the wrong answer here, even though no data reaches you.
Chrome's [User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
(question 3) says handling must be disclosed even when data is "processed or
stored locally on a user's device", and question 2 counts capturing data from a
web page as handling. The dashboard's labels may differ slightly from these.

| Data type | Tick? | Why |
| --- | --- | --- |
| Website content | **Yes** | It reads the page's title, creator, license and image, and saves them to files and to the credits list in this browser |
| Web history | **Yes** | Each record, and each row of the credits list, holds the page's address, title and the time of the save. The FAQ counts the addresses a user visits as web browsing activity. This is the cautious reading: only pages the user saves from are recorded |
| Personally identifiable information | No | It asks for nothing about the user. A photographer's name comes from the public page and is covered by website content |
| Health, financial, authentication, personal communications, location | No | Never read as such; there is no sign-in or form for them |
| User activity | No | No click, scroll or keystroke logging. The only input is the credit form, saved in the user's own file |

Certify all the disclosure statements. They follow the
[Limited Use policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use),
and each is true of 2.0.0: no user data is sold or passed to third parties, used
for anything but the single purpose, or used for credit or lending decisions.

Privacy policy URL:

```text
https://github.com/owencorpening/oat-creditline/blob/master/PRIVACY.md
```

## Where each claim comes from

| Claim | Code |
| --- | --- |
| Two files; what the record holds | `saveFiles` in `background.js`; `sidecar`, `filesFor` in `capture.js` |
| The stock sites' own licenses | `LICENSES`, `detectLicense`, `chooseLicense` in `capture.js`, by the page's address, and on Unsplash by the image's address too, for Unsplash+. It can't tell other images there that have different terms, hence "Check the license before you publish" |
| Licenses stated on other pages | `readPageCredit` in `background.js` |
| Check, correct or cancel before saving | `needsReview` in `capture.js`; `review`, `reviewCredit` in `background.js` |
| "unknown" when nothing is found or entered | `licenseFields` in `capture.js` |
| Search grids, and opening the photo's own page | `gridCard`, `creditFromPhotoPage` (same origin only) in `background.js` |
| The copy the page is showing | `info.srcUrl` in `background.js`; `buildCapture` in `capture.js` |
| Toolbar button saves the main image | `chrome.action.onClicked`, `bestImage` in `background.js` |
| Folder inside Downloads | `cleanFolder` in `capture.js`; `options.js` |
| Credit inside the file | `embed.js`; `embedding`, `readImage` in `background.js` |
| No server or analytics | No required host permissions; the only `fetch` calls are the same-site one above and `readImage`, for the image being saved, and the image goes through `chrome.downloads` |
| The credits list, kept only in this browser | `addToList` in `background.js`; `creditRow`, `toCsv` in `capture.js`; `credits.js` |
| Draftsman's format | The `sidecar` comment in `capture.js`, and the README's "With Draftsman" |
