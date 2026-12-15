# CreditLine and its alternatives

## Summary

No tool found logs an image's photographer and license to your own Google Sheet. The everyday alternative is copying the credit by hand: Unsplash and Pexels don't require attribution but appreciate it, and Unsplash suggests a ready-made line such as "Photo by … on Unsplash". That needs nothing installed, but leaves no record of what you used. The closest extension is Add to Sheets, which saves text, links and image URLs to a Google Sheet in columns you set up yourself; it doesn't look up photographers or licenses. Image Witness keeps a local log of each image's page and image URL, but no credit or license. CreditLine wins on doing the whole step in one right-click: a row with source, photographer and license in your own Sheet, and the image saved with a matching name. It loses on setup: about ten minutes to make the Sheet and deploy your own Apps Script web app, and it isn't in the Chrome Web Store yet.

## Feature comparison

| Feature | CreditLine [1] | Copying the credit by hand [2] [3] [4] | Add to Sheets [5] | Image Witness [6] |
| --- | --- | --- | --- | --- |
| Price | Free, MIT | Free | Not stated; offers in-app purchases | Not stated |
| Setup | Chrome extension plus your own Apps Script web app, about 10 minutes | None | Chrome extension and Google sign-in | Chrome extension |
| Writes to your Google Sheet | Yes, through your own web app | No | Yes | No; a local log, exported as a signed zip |
| Photographer and license recorded | Yes; photographer looked up through the Unsplash and Pexels APIs, other sites from the page | Unsplash suggests a ready-made credit line; you copy it | Only in columns you fill yourself | Not stated |
| Saves the image file | Yes, with a matching name | No | Not stated; it saves image URLs | Not stated |
| Works where | Single photo pages and search grids | Unsplash and Pexels photo pages | Any page | Any page |
| In the Chrome Web Store | Not yet; download from GitHub releases | n/a | Yes | Yes |

## Sources

Checked dates are `YYYY-MM-DD`. Refresh at each minor release or every six months, whichever comes first.

1. CreditLine (formerly Image Attribution Logger): [README.md](../README.md), `LICENSE` and `extension/manifest.json` in this repository, version 1.0.1, checked 2026-12-10
2. Unsplash License: <https://unsplash.com/license>, checked 2026-12-10
3. Unsplash attribution guideline: <https://help.unsplash.com/en/articles/2511315-guideline-attribution>, checked 2026-12-10
4. Pexels License: <https://www.pexels.com/license/>, checked 2026-12-10
5. Add to Sheets: <https://chromewebstore.google.com/detail/hgilhmbegaanegfbcppneigcmhgoinib>, version 1.7.0, checked 2026-12-10
6. Image Witness: <https://chromewebstore.google.com/detail/egccpoagmdckllofokcpafmgkfdcjkin>, version 1.0.1, checked 2026-12-10
