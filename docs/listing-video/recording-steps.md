# CreditLine listing video: recording steps

What to film and why: [script.md](script.md). Everything recorded or rendered
goes to `~/Videos/creditline-listing/` and is never committed:

```text
~/Videos/creditline-listing/
  clips/      the recorder's shots, results.json, frames, downloads/
  raw/        Owen's Spectacle takes: menu.*, sheet.*
  frames/     one frame per shot of the render
  creditline-listing-1280x720.mp4
```

**Wait for the Sheet change before the final takes.** Until it lands, the toast
says "Logged to your Sheet" (script.md, "Before filming"). Everything below
works now, for rehearsal.

## Rules

- Only the demo profiles: `~/.config/creditline-demo-chrome` (the extension)
  and `~/.config/creditline-demo-chrome-sheet` (the Sheet shot). Never
  `~/.config/google-chrome`.
- The web app URL and token are typed by Owen alone, once, in step 2. Nothing
  in the tools reads, types or films them. Never film the options page.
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

## 2. Once, Owen: set up the demo profile

```bash
node tools/record-listing.mjs --setup
```

1. A Chrome window opens on a new, empty profile in
   `~/.config/creditline-demo-chrome`, with CreditLine loaded unpacked from this
   checkout's `extension/` folder, and the extension's **CreditLine options**
   tab open.
2. Paste your **Web app URL** and your **secret token**, click **Save**. Leave
   the three boxes as they are (image and `.meta.json` on, title server off).
3. Close the window. The command ends.

Don't screen-record while you do this.

Why the tool loads the extension, and not chrome://extensions → Load unpacked:
branded Chrome ignores `--load-extension`, so every recorder run loads
`extension/` through the DevTools protocol. The extension's ID, and so where
Chrome keeps your saved settings, comes from the folder's path. `--setup` writes
that path to `creditline-demo.json` in the profile, and the recorder refuses to
run from another folder. Run everything from `~/dev/image-capture`. If that
folder moves, run `--setup` again.

Each load counts as a fresh install, so CreditLine opens its options tab each
time the recorder starts. The recorder closes it within about a second and
never films it, but it flashes on screen. **Don't run Spectacle while the
recorder or `--open` is starting.**

## 3. The recorder's shots (3 to 7)

```bash
node tools/record-listing.mjs
```

A 1280x800 Chrome window opens and works through the shots: the Unsplash,
Pexels and Wikimedia Commons pages, `chrome://downloads`, then the `.meta.json`.
Each photo is logged for real, so each run adds rows to your Sheet; delete them
afterwards if you like. It takes about two minutes. Don't touch the window while
it runs.

- It films only the shot tabs (a DevTools screencast of that one tab), never
  the browser's own bars or the options tab.
- Downloads go to `~/Videos/creditline-listing/clips/downloads/`, not
  `~/Downloads`, so the image watcher doesn't file them.
- It prints a table: each shot's status and the toast it showed. `ok` is a good
  take. `needs Owen` names what stopped it: a bot check (with a
  `<shot>-blocked.png`), or "opened its options tab" (no settings saved: do
  step 2).
- Re-record some shots only: `node tools/record-listing.mjs --only pexels,commons`.
  `results.json` keeps the other shots' entries.
- Unsplash showed "Checking your browser before accessing unsplash.com" to the
  recorder on 2026-12-22, every time. Its clip is only the stand-in for shot 2,
  and shot 2 is Owen's own take, so it doesn't matter. Shot 7 then uses the
  Pexels `.meta.json`.

Look at `clips/*-frame.png` before rendering.

## 4. Owen, Spectacle: the right-click take (shot 2)

Spectacle on KDE Wayland: **Meta+Alt+R** starts recording the full screen;
press it again, or click Spectacle's recording icon in the system tray, to stop. Spectacle saves to its folder (Configure → Save → Location,
by default `~/Videos`). Set it to `~/Videos/creditline-listing/raw/` for these
takes, or move the files there.

1. Open the demo profile on the photo, with the extension loaded:

   ```bash
   node tools/record-listing.mjs --open https://unsplash.com/photos/walton-lighthouse-on-rocky-breakwater-Nhs0sLAn1Is
   ```

   Wait until the terminal says **Ready**: the options tab has been closed by then.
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

## 5. Owen, Spectacle: the Sheet take (shot 8, cuttable)

This one needs your Google sign-in, so it's yours alone. Use a separate clean
profile, not the extension's (a plain Chrome start on the extension's profile
could clear the settings of an extension it doesn't know):

```bash
google-chrome --user-data-dir="$HOME/.config/creditline-demo-chrome-sheet" --no-first-run
```

1. Sign in to Google in that window (once; the profile keeps it). Open your
   CreditLine Sheet and maximize the window.
2. Scroll so the newest rows, from your shot 2 take and the recorder's run,
   are in view, with the header row. Hide or scroll past rows you'd rather not
   show.
3. **Meta+Alt+R**, wait 5 seconds, rest 3 seconds on the rows, move the pointer
   slowly along the newest row (name, source, photographer, license, credit
   line), rest 3 seconds, **Meta+Alt+R**.
4. Rename the file to `~/Videos/creditline-listing/raw/sheet.<ext>`.

The address bar shows the Sheet's ID: the default crop, `SHEET_BOX=0,0.12,1,0.82`,
leaves the top 12 percent of the screen out. Check it on the frame, and set
`SHEET_IN` to when the rows are in view.

## 6. Render

```bash
MENU_IN=6.2 MENU_BOX=0,0.08,1,0.86 SHEET_IN=5 tools/render-listing-video.sh
SHEET=0 tools/render-listing-video.sh      # the cut without the Sheet
```

It prints the length and lists any shot it left out (a missing clip or take).
Look at `~/Videos/creditline-listing/frames/` (one frame from the middle of
every shot, named by its time) before using the video. Needs ffmpeg,
rsvg-convert and the Inter font (`fc-match Inter`).

## Testing the tools without your token

```bash
node tools/record-listing.mjs --test                  # every toast shows an error; nothing downloads
node tools/record-listing.mjs --test --fake-web-app   # a local stand-in answers "Success": downloads too
```

`--test` uses its own profile, `~/.config/creditline-demo-chrome-test`, and
stores a made-up web app URL and token in it. Output goes to
`~/Videos/creditline-listing/test-run/`. With `--test` the error toast is
expected. `--fake-web-app` sends the made-up URL to a local server and never
reaches Google. These runs test the recorder; they aren't footage.
