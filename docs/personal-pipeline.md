# The author's routing pipeline (optional)

CreditLine works on its own: the bookmarklet, the Apps Script web app and your Google Sheet. This page documents the extra pieces the author runs on his own Linux machine to file each downloaded image into a writing project. Nothing here is needed to log images.

| Component | What it does |
| --------- | ------------ |
| `watch-images.py` | Watches `~/Downloads/` and moves camelCase images into the inbox, `_inbox/<imageName>/`, writing `url.txt`, `license.txt` and `photographer.txt` from the matching `.meta.json` |
| `tools/file-images` | Files each inbox image into the folder of the draft that uses it (dry run by default; `--apply` to move) |
| Ledger Worker (separate, private) | A Cloudflare Worker + D1 database that Code.gs forwards captures to when `LEDGER_API_URL` is set; it mirrors status columns H–K back into the Sheet hourly |

Paths such as the asset folder (`IMAGES_BASE` in `watch-images.py`, and the `--assets` and `--content` defaults in `tools/file-images`) are the author's; change them for your own setup.

Column F (post title) is filled only if something on your computer answers `http://localhost:9876/` with the title as plain text. The author used to run a small title server for this; it was retired once `tools/file-images` started tying each image to its article.

## Deploying changes

```bash
npm run deploy
```

1. Builds the bookmarklet (`build-bookmarklet.sh`, token and URL from `.credentials`) and copies it to the clipboard
2. Copies `watch-images.py` to `~/.local/bin/`
3. Restarts the `image-watch` systemd user service

## Watch script setup

```bash
cp watch-images.py ~/.local/bin/watch-images
chmod +x ~/.local/bin/watch-images

mkdir -p ~/.config/systemd/user
cp image-watch.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now image-watch
systemctl --user status image-watch
```

## File routing

Every image lands in `<asset folder>/_inbox/<imageStem>/` (`~/dev/oat-assets/_inbox/`), with its provenance files beside it. The watcher deletes the `.meta.json` once it has written them.

Files that don't match camelCase (for example `Screenshot 2026-04-17.png` or `unsplash-abc123.jpg`) are ignored. Moves are logged to `~/.image-watch.log`.

Once a draft in `~/dev/oat-content/drafts/` mentions an image's file name, file it:

```bash
tools/file-images            # dry run: planned moves, and the diff of any draft link it would fix
tools/file-images --apply    # move the folders and fix the links
```

- The folder follows the draft, the same rule the OAT Image Staging extension uses: `drafts/water-series/part-10-gwetc-execution/…md` → `water-series/part-10/<imageStem>/`; `drafts/<series>/<file>.md` → `<series>/<file>/`.
- An image two drafts use is filed with the first (by path), and the second is listed as a warning.
- Nothing a published article mentions is moved, nothing under `published/` is rewritten, and a folder that already exists at the destination is left alone.
- Drafts that link to the inbox address (`…/_inbox/<imageStem>/…`) are rewritten to the new folder; links by file name only are left as they are.
- It doesn't commit or push. Push oat-assets before the drafts that link to the new addresses.

## Ledger mirror

When `LEDGER_API_URL` (and `LEDGER_API_TOKEN`) are set in Script Properties, `doGet` also POSTs each capture to `<LEDGER_API_URL>/captures/image`. A ledger outage never blocks Sheet logging. The Worker's own hourly Cron Trigger refreshes columns H–K for rows it recognises by Source URL and appends rows the Sheet lacks.

`syncFromLedger()` in Code.gs did this from an Apps Script time-driven trigger until that trigger's auth expired silently; it is kept, unwired, as a manual fallback (Run ▶ in the editor).
