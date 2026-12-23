# CreditLine and its alternatives

## Summary

No tool found saves an image together with a record of its photographer and license. The everyday alternative is copying the credit by hand: Unsplash and Pexels don't require attribution but appreciate it, and Unsplash suggests a ready-made line such as "Photo by … on Unsplash". That needs nothing installed, but leaves no record of what you used. The closest extension is Add to Sheets, which saves text, links and image URLs to a Google Sheet in columns you set up yourself; it doesn't look up photographers or licenses. Image Witness keeps a local log of each image's page and image URL, but no credit or license. CreditLine wins on doing the whole step in one right-click, with no setup: the image saved with a `.json` record of its source, photographer and license beside it, which Draftsman reads to place the image with its credit. It loses on keeping no spreadsheet (Add to Sheets does), and it isn't in the Chrome Web Store yet.

## Feature comparison

| Feature | CreditLine [1] | Copying the credit by hand [2] [3] [4] | Add to Sheets [5] | Image Witness [6] |
| --- | --- | --- | --- | --- |
| Price | Free, MIT | Free | Not stated; offers in-app purchases | Not stated |
| Setup | Chrome extension; nothing to set up | None | Chrome extension and Google sign-in | Chrome extension |
| Writes to your Google Sheet | No; a `.json` record beside each saved image | No | Yes | No; a local log, exported as a signed zip |
| Photographer and license recorded | Yes, from the page: the stock site's license, or the license the page states, which you check before saving | Unsplash suggests a ready-made credit line; you copy it | Only in columns you fill yourself | Not stated |
| Saves the image file | Yes, with its record beside it | No | Not stated; it saves image URLs | Not stated |
| Works where | Single photo pages and search grids | Unsplash and Pexels photo pages | Any page | Any page |
| In the Chrome Web Store | Not yet; download from GitHub releases | n/a | Yes | Yes |

## Sources

Checked dates are `YYYY-MM-DD`. Refresh at each minor release or every six months, whichever comes first.

1. CreditLine (formerly Image Attribution Logger): [README.md](../README.md), `LICENSE` and `extension/manifest.json` in this repository, version 2.0.0, checked 2026-12-23
2. Unsplash License: <https://unsplash.com/license>, checked 2026-12-10
3. Unsplash attribution guideline: <https://help.unsplash.com/en/articles/2511315-guideline-attribution>, checked 2026-12-10
4. Pexels License: <https://www.pexels.com/license/>, checked 2026-12-10
5. Add to Sheets: <https://chromewebstore.google.com/detail/hgilhmbegaanegfbcppneigcmhgoinib>, version 1.7.0, checked 2026-12-10
6. Image Witness: <https://chromewebstore.google.com/detail/egccpoagmdckllofokcpafmgkfdcjkin>, version 1.0.1, checked 2026-12-10
