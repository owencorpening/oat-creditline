# CLAUDE.md — oat-creditline

## Status
- **State:** Shipped
- **Last updated:** 2026-12-15

## What this repo is

Two-part image pipeline for Owen's Substack content workflow:

1. **Bookmarklet** (`bookmarklet.js`) — runs in browser, scrapes og:image + metadata, logs to Google Sheet via Apps Script, downloads image to `~/Downloads/` with camelCase filename
2. **Watch script** (`watch-images.py`) — background daemon, monitors `~/Downloads/`, moves camelCase images to `~/dev/oat-assets/_inbox/<imageName>/` with their credit files; `tools/file-images` later files them into the folder of the draft that uses them

## Key file locations

| File | Purpose |
| ---- | ------- |
| `bookmarklet.js` | Readable source — minify via `npm run deploy` before installing |
| `Code.gs` | Google Apps Script — must be manually deployed at script.google.com after changes |
| `watch-images.py` | Watchdog daemon — installed to `~/.local/bin/watch-images` |
| `tools/file-images` | Files `oat-assets/_inbox/<image>/` folders into the folder of the draft that uses them (dry run by default) |
| `build-bookmarklet.sh` | Injects `SECRET_TOKEN` and `WEB_APP_URL` from `.credentials` and prints the minified bookmarklet (`npm run build`) |
| `deploy.sh` | Runs the build, copies it to the clipboard, installs the watcher, restarts it |
| `docs/personal-pipeline.md` | Owen's watcher / file-images / ledger setup, kept out of the public README |
| `image-watch.service` | systemd unit for watch-images |

## Column F (post title)

The bookmarklet, and the extension when its option is on, fetch `http://localhost:9876/` and send the text as `postTitle` (column F). Owen's title server, `setimage` and `~/.image-watch-title` were retired on 2026-12-15: `tools/file-images` now ties an image to its article, so F is left empty. Nothing breaks when nothing answers on that port.

## Deploy workflow

```bash
# After any code change:
npm run deploy
# → bookmarklet minified and on clipboard (paste into Chrome bookmark)
# → watch-images.py copied to ~/.local/bin/
# → image-watch restarted

# After Code.gs changes:
# Go to script.google.com → Deploy → Manage deployments → New version
# Same URL — no bookmarklet update needed
```

## Google Sheet columns

| Col | Content |
| --- | ------- |
| A | Timestamp |
| B | camelCase image name |
| C | Source URL |
| D | Photographer (from Pexels/Unsplash API — may differ from bookmarklet alert) |
| E | License |
| F | Post title — empty since the title server was retired (2026-12-15) |
| G | Attribution string |

## Credentials (in Apps Script Properties — never in code)

- `SECRET_TOKEN` — bookmarklet auth token
- `UNSPLASH_ACCESS_KEY`
- `PEXELS_ACCESS_KEY`
- `SHEET_ID`

## Ledger mirror (columns H–L)

`Code.gs` also forwards bookmarklet captures to a D1 ledger Worker
(`oat-tools/tools/d1/`) that's the source of truth for staging/placement
state. Columns H–L (status, placed_in, placed_date, target, image_src) are
mirrored back into the sheet by that Worker's own hourly Cron Trigger —
**not** by an Apps Script trigger anymore. `syncFromLedger()` still exists
in `Code.gs` but is undeployed, kept only as a manual fallback. See
`oat-tools/tools/d1/README.md`'s "Scheduled Sync" section for how it works
and its secrets.
