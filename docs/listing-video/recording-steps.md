# CreditLine listing video: recording steps

What to film and why: [script.md](script.md). Everything recorded or rendered
goes to `~/Videos/creditline-listing/` and is never committed:

```text
~/Videos/creditline-listing/
  clips/      the recorder's shots, results.json, frames, downloads/
  raw/        Owen's Spectacle take: menu.*
  frames/     one frame per shot of the render
  creditline-listing-1280x720.mp4
```

These steps are for CreditLine 2.0, which needs no setup: no Sheet, no web app,
no token. Takes made with 1.2.0 can't be used (script.md, "Before filming").

## Rules

- Only the demo profile, `~/.config/creditline-demo-chrome`. Never
  `~/.config/google-chrome`.
- Never film the options page.
- If a site shows a bot check or a sign-in page, the recorder stops that shot
  and marks it "needs Owen". Don't try to get past one; try again another day,
  or film that page by hand.

## 1. Once: install

In the main checkout, after this branch is merged:

```bash
cd ~/dev/image-capture
npm ci
mkdir -p ~/Videos/creditline-listing/raw
```

Google Chrome (stable) must be installed; the recorder drives it through
Playwright, and no Playwright browser download is needed.

There's no setup step: the recorder makes the demo profile itself, and
CreditLine saves to `Downloads/CreditLine` without any settings. Run everything
from `~/dev/image-capture` (or wherever your checkout is). Branded Chrome
ignores `--load-extension`, so every run loads `extension/` through the
DevTools protocol.

## 2. The recorder's shots (3 to 7)

```bash
node tools/record-listing.mjs
```

A 1280x800 Chrome window opens and works through the shots: the Unsplash,
Pexels and Wikimedia Commons pages, `chrome://downloads`, then one of the saved
`.json` records. Each photo is saved for real. It takes about two minutes. Don't
touch the window while it runs.

- It films only the shot tabs (a DevTools screencast of that one tab), never
  the browser's own bars.
- The profile's Downloads folder is `~/Videos/creditline-listing/clips/downloads/`,
  not `~/Downloads`, so the captures land in `clips/downloads/CreditLine/` and
  the image watcher doesn't file them.
- It prints a table: each shot's status and the toast it showed. `ok` is a good
  take. `needs Owen` names what stopped it: a bot check (with a
  `<shot>-blocked.png`).
- Re-record some shots only: `node tools/record-listing.mjs --only pexels,commons`.
  `results.json` keeps the other shots' entries.
- Unsplash showed "Checking your browser before accessing unsplash.com" to the
  recorder on 2026-12-22, every time. Its clip is only the stand-in for shot 2,
  and shot 2 is Owen's own take, so it doesn't matter. Shot 7 then uses the
  Pexels `.json`.

Look at `clips/*-frame.png` before rendering.

## 3. Owen, Spectacle: the right-click take (shot 2)

Spectacle on KDE Wayland: **Meta+Alt+R** starts recording the full screen;
press it again, or click Spectacle's recording icon in the system tray, to stop. Spectacle saves to its folder (Configure → Save → Location,
by default `~/Videos`). Set it to `~/Videos/creditline-listing/raw/` for these
takes, or move the files there.

1. Open the demo profile on the photo, with the extension loaded:

   ```bash
   node tools/record-listing.mjs --open https://unsplash.com/photos/walton-lighthouse-on-rocky-breakwater-Nhs0sLAn1Is
   ```

   Wait until the terminal says **Ready**.
   If Unsplash shows a bot check, close the window and try later; or film the
   same take on the Pexels photo from script.md, and change shot 2's caption.
2. Scroll so the whole photo is in view. Close any other window over Chrome.
3. **Meta+Alt+R**. Wait 5 seconds (Spectacle's "Recording" notice fades in a corner).
4. Move the pointer onto the photo, rest a second, right-click, rest a
   second on the menu so **Log this image** can be read, click it.
5. Leave the pointer still while the toast shows (6 seconds). Then **Meta+Alt+R**.
6. Rename the file to `~/Videos/creditline-listing/raw/menu.<ext>`. Close the
   Chrome window.

Then set the in-point and crop for the render: `MENU_IN` is about one second
before the right-click (seconds into the file). `MENU_BOX` is the part of the
screen to show, as `x,y,w,h` fractions. Keep the taskbar out, and the address
bar too if you like (it only shows unsplash.com). A box near 16:9 fills the
frame. Example: `MENU_IN=6.2 MENU_BOX=0,0.08,1,0.86`.

## 4. Render

```bash
MENU_IN=6.2 MENU_BOX=0,0.08,1,0.86 tools/render-listing-video.sh
```

It prints the length and lists any shot it left out (a missing clip or take).
Look at `~/Videos/creditline-listing/frames/` (one frame from the middle of
every shot, named by its time) before using the video. Needs ffmpeg,
rsvg-convert and the Inter font (`fc-match Inter`).

## Testing the recorder

```bash
node tools/record-listing.mjs --test
```

`--test` uses its own profile, `~/.config/creditline-demo-chrome-test`, and
writes to `~/Videos/creditline-listing/test-run/`. These runs test the
recorder; they aren't footage.
