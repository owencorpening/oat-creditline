# CreditLine listing video: script

A short video for the Chrome Web Store listing: about 51 seconds with the
Sheet shot, 45 without it. 1280x720, silent, burned-in captions, CreditLine
title and end cards.

How to record it: [recording-steps.md](recording-steps.md). Rendered by
`tools/render-listing-video.sh`; the extension shots are recorded by
`tools/record-listing.mjs`. Nothing recorded or rendered is committed: it all
goes to `~/Videos/creditline-listing/`.

## Before filming: the Sheet

Owen's plan for CreditLine (2026-12-20) drops the Google Sheet and retires the
bookmarklet. As of 2026-12-22 that hasn't landed: the extension still needs a
web app URL and token, and its toast still begins "✓ Logged to your Sheet".
So:

- The Sheet appears in one shot only, shot 8, which can be cut
  (`SHEET=0 tools/render-listing-video.sh`). No other shot or caption names it.
- The toast's own first line says "Logged to your Sheet" in shots 2, 3 and 5.
  That's the extension's real text, so it can't be edited out honestly.
  **Film the final takes after the Sheet change lands**, when the toast says
  what the new version does. Takes before then are rehearsals.

## Rules for every shot

- The real extension, on live, public, openly licensed photo pages: Unsplash,
  Pexels, Wikimedia Commons.
- Never a price, and never a product domain (the cards carry none; keep
  CreditLine's site and repo out of every frame).
- Never the options page, the web app URL or the token.
- The Chrome profile is the demo one, `~/.config/creditline-demo-chrome`, never
  Owen's everyday profile.

## Shots

Times are in the finished video. "Recorder" shots come from
`node tools/record-listing.mjs`; "Owen" shots he films with Spectacle (see
recording-steps.md), because Playwright can't film Chrome's native right-click
menu, and the Sheet needs his Google sign-in.

| # | Time | Length | Who | Page / source | What happens | Caption |
|---|------|--------|-----|---------------|--------------|---------|
| 1 | 0:00 | 4 s | card | Title card | Wordmark, "Right-click a photo. Keep its credit." | — |
| 2 | 0:04 | 8 s | **Owen** (`raw/menu.*`) | Unsplash: [Walton Lighthouse](https://unsplash.com/photos/walton-lighthouse-on-rocky-breakwater-Nhs0sLAn1Is), Paulius Dragunas | Right-click the photo, the menu opens, **Log this image**, the toast with photographer and license | 0:04–0:07.5 "Right-click a photo, then Log this image." · 0:07.5–0:12 (top) "CreditLine reads who took it and its license." |
| 3 | 0:12 | 6 s | Recorder (`pexels`) | Pexels: [red lighthouse on top of hills](https://www.pexels.com/photo/red-lighthouse-on-top-of-hills-beside-sea-693751/), Mauricio Artieda | The toast, zoomed 1.5x on the corner: photographer, Pexels License, saved files | (top) "Pexels too: photographer and license, read for you." |
| 4 | 0:18 | ~6 s | Recorder (`commons`) | Wikimedia Commons: [Belle Tout lighthouse March 2017](https://commons.wikimedia.org/wiki/File:Belle_Tout_lighthouse_March_2017.jpg), Arild Vågen, CC BY-SA 4.0 | "Check the credit before saving" opens with creator, license and source page read from the page's license box; the pointer goes to Save | "On other sites, it reads the license the page states..." |
| 5 | 0:24 | 5 s | Recorder (`commons`) | same | Save; the toast with Arild Vågen and CC BY-SA 4.0 | (top) "...and you check it before anything is saved." |
| 6 | 0:29 | 4.5 s | Recorder (`downloads`) | `chrome://downloads` | The image and its `.meta.json`, both "Downloaded by extension: CreditLine", named to match | "The image lands in Downloads, named to match..." |
| 7 | 0:34 | 5.5 s | Recorder (`meta`) | the `.meta.json`, opened in a tab | name, url, photographer, license, imageSrc | "...with a .meta.json record of its credit beside it." |
| 8 | 0:39 | 6 s | **Owen** (`raw/sheet.*`), **cuttable** | his CreditLine Sheet, signed in to Google | The new rows from shots 2–5, scrolled into view | "Each capture is also a row in your own Google Sheet." |
| 9 | 0:45 | 6 s | card | End card | Wordmark, "Photographer, license and source, saved with every image.", "Add CreditLine to Chrome" | — |

Total: 51 s; 45 s with shot 8 cut.

Notes on the shots:

- **Shot 2** is the only place the right-click menu shows, so it is Owen's take
  from right-click to toast, in one go. If there's no `raw/menu.*` yet, the
  render uses the recorder's Unsplash clip (logged with the toolbar button, no
  menu) with only the second caption, and says so.
- **Recorder shots** log with the extension's toolbar button
  (`Extensions.triggerAction`), which runs the same capture as the menu. A dark
  dot with a white ring stands for the pointer.
- **Shot 7** shows the `.meta.json` of the first photo that saved one, in the
  order Unsplash, Pexels, Commons.
- **The toast** stays 6 seconds; shots 2, 3 and 5 end before it goes.
- In-points come from the recorder's `results.json` (the moment each toast,
  dialog and Save happened), so a re-recording needs no re-timing.

## Cards

Both cards: ink (#1E2226) background, the dark wordmark from
`brand/master/creditline-wordmark-dark.svg` (icon, CreditLine, AN OAT TOOL),
lines in Inter Medium in limestone (#F4F1EA), the call to action in sage light
(#A9CDB2), 0.4 s fades. Neither carries a price, a URL or the Sheet. The Web
Store's own marquee and promo tiles are in `brand/exports/`
(`cws-marquee-1400x560.png`, `cws-promo-small-440x280.png`); the video doesn't
use them.

## Captions

Inter Medium, 32 px, limestone on a 75 percent ink band across the frame; at
the bottom, or at the top where the toast sits at the bottom right. Every
caption fits one line.

## Photo credits (for the listing's description, if wanted)

- Walton Lighthouse, Paulius Dragunas, Unsplash License
- Red lighthouse on top of hills beside sea, Mauricio Artieda, Pexels License
- Belle Tout lighthouse, March 2017, Arild Vågen, CC BY-SA 4.0, via Wikimedia Commons
