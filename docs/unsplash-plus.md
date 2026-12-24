# Telling Unsplash+ images from free ones (issue #45)

## What CreditLine does

| Image on Unsplash | Saved as | Check first? |
|---|---|---|
| Address on `plus.unsplash.com`, or with `premium_photo` in it | `unsplash-plus` | Yes |
| Address on `images.unsplash.com`, without `premium_photo` | `unsplash` | No |
| Anything else, or a picture that isn't its own photo's card on an Unsplash+ photo's page | what you type, else `unknown` | Yes |

## What is not confirmed

On 2026-12-24 Unsplash answered a signed-out headless browser with 403, "Access
Denied", on a search page. No further visit was made. So the addresses above are what
this repo already relied on, not something read from today's pages, and the
tests use made-up markup. The label Unsplash shows on these images isn't used.

## What Owen should save

In your own Chrome, signed out of Unsplash (a private window is fine):

1. Search for something common, such as `harbor`. Scroll until the grid shows both
   an Unsplash+ image and a free one.
2. Ctrl+S, "Webpage, Complete", into `~/Downloads/unsplash-fixtures/` as `grid`.
3. Open the Unsplash+ image in a new tab. Save it the same way as `photo-plus`.
4. Open a free image in a new tab. Save it as `photo-free`.

Don't use the download button on the Unsplash+ image. From those three pages, small
fixtures for the tests can be cut, and the table above confirmed or corrected.
