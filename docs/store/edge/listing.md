# Edge Add-ons listing: CreditLine

Text to paste into Partner Center. The rules are from Microsoft's
[Publish a Microsoft Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension),
steps 5 and 7, updated 2026-08-12 and read 2026-12-25. Policy 1.1.2 of the
[developer policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies)
adds that nothing may name another browser. `npm test` checks the texts and
pictures here against both.

| Field | Rule | Ours |
| :--- | :--- | :--- |
| Extension name | Read-only, from the package. No limit given | 10 characters |
| Short description | Read-only, from the package. No limit given | 126 characters |
| Description | Required, 250 to 10,000 characters | about 2,900 characters |
| Extension logo | Required, square, 300 × 300 recommended, at least 128 × 128 | 300 × 300 |
| Small promotional tile | Optional, 440 × 280 | 440 × 280 |
| Large promotional tile | Optional, 1400 × 560 PNG | 1400 × 560 |
| Screenshots | Optional, at most 6, each 640 × 480 or 1280 × 800 | None yet |
| YouTube video | Optional | None |
| Search terms | Optional, at most 7, each 30 characters, 21 words in all | 7 terms, 15 words |

## Extension name

From the package:

```text
CreditLine
```

## Short description

From the package:

```text
Right-click any image to save it with its source, photographer and license, ready for Draftsman to place with a proper credit.
```

## Description

The Chrome text with the browser's name out, and with Copy credit, article
folders and signed lists added, since Edge asks for the full functionality.

```text
CreditLine saves an image together with where it came from, who made it and its license, so you can credit it properly when you publish.

Right-click a photo and choose "Log this image". CreditLine saves two files to a folder in your Downloads: the image, and a small .json record beside it with the title, creator, license, source page and date.

WHAT IT DOES
• On Unsplash, Pexels and Pixabay, it records the site's own license and the photographer's name when the page shows it.
• On other sites, it looks for a license stated on the page, such as the license box on Wikimedia Commons. It then shows you the creator, license and source page to correct or cancel before saving.
• When no license is found and you don't enter one, it records the license as "unknown" instead of guessing.
• On a search grid, it records the photo you clicked, not the search page.
• The toolbar button saves the page's main image.
• Copy credit puts a ready-made credit on your clipboard, as rich text, HTML, Markdown or plain text.
• Name the article you're working on, and its images go into a folder of their own.
• A credits list shows what you saved for each article and marks unknown licenses. You can edit it and export it to a CSV file, or as a signed list that shows if it was changed afterwards. It is stored only in this browser.
• If you turn it on, the credit is also written into the saved JPEG, PNG or WebP file itself.

GETTING STARTED
There is nothing to set up. Files go to Downloads/CreditLine; you can choose another folder inside Downloads in the options.

WITH DRAFTSMAN
The records are in the format Draftsman, a separate tool for preparing articles, reads from an image folder. You don't need it: the records open in any text editor, and CreditLine works on its own.

GOOD TO KNOW
• A right-click saves the largest version the page offers of that image, which on a search grid can still be smaller than the original.
• Page details can be missing or wrong. Check the license before you publish.
• Extensions can't read some pages, such as the browser's own settings pages and the add-ons store.
• It is made for a computer, not for phones. It is in English.
• The signed list needs version 137 or later of Microsoft Edge.

PRIVACY
CreditLine reads a page only when you use it there. It has no account, analytics or server, and sends nothing to the developer. The image is downloaded from the site that hosts it, and on some search grids CreditLine opens the photo's own page on the same site to find the photographer's name. Writing the credit into the file is off by default; turning it on asks for access to websites, which is used only to read the image you are saving, and turning it off gives that access back. If you remove it, your browser opens a page on my website that asks why. Answering is optional, and the page's address says nothing about you.

CreditLine is an independent tool. It is not made or endorsed by Unsplash, Pexels, Pixabay or the Wikimedia Foundation.

Free and open source: https://github.com/owencorpening/oat-creditline
```

## Category

**Photos** if the list has it, else **Productivity**. The page doesn't name the
choices, and the list shows only after you sign in.

## Search terms

One per box:

```text
image credit
photo attribution
image license
photographer credit
Creative Commons
save image source
stock photos
```

## Links

Checked 2026-12-25.

| Field | Value |
| :--- | :--- |
| Website (optional) | `https://github.com/owencorpening/oat-creditline`. Microsoft wants a page on your own site, and there is none for CreditLine yet (`/tools/creditline/` gives a 404). **Owen:** or leave it empty |
| Support contact (optional) | `https://github.com/owencorpening/oat-creditline/issues`. Shown to everyone |
| Privacy policy | `https://github.com/owencorpening/oat-creditline/blob/master/PRIVACY.md` ([needs a change first](privacy-answers.md#privacy-policy-url)) |

## Images

| What | File | State |
| :--- | :--- | :--- |
| Logo, 300 × 300 | `docs/store/edge/logo-300.png` | Made for this, from the store icon's own drawing: `rsvg-convert -w 300 -h 300 brand/exports/svg/icon-cws128.svg` |
| Small tile, 440 × 280 | `brand/exports/cws-promo-small-440x280.png` | Fits as it is, names no browser |
| Large tile, 1400 × 560 | `brand/exports/cws-marquee-1400x560.png` | Fits as it is, names no browser |
| Screenshots, 1280 × 800 | **Missing** | Optional here. The repo has no art to make them from. The ones planned for Chrome (`../checklist.md`, "Screenshots") are the right size for both stores, as long as no other browser shows in them |

The repo's other pictures don't fit any field: 1200 × 630, 1280 × 640 and
1280 × 320.
