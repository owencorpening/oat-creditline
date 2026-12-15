# The author's routing pipeline (optional)

CreditLine works on its own: the bookmarklet, the Apps Script web app and your Google Sheet. This page documents the extra pieces the author runs on his own Linux machine to file each downloaded image into a writing project. Nothing here is needed to log images.

| Component | What it does |
| --------- | ------------ |
| `watch-images.py` | Watches `~/Downloads/` and moves camelCase images into the active section folder, writing `url.txt`, `license.txt` and `photographer.txt` from the matching `.meta.json` |
| `setimage.sh` | Sets the active section in `~/.image-watch-config` and the post title in `~/.image-watch-title` |
| `image-title-server.py` | Serves `~/.image-watch-title` on `http://localhost:9876/`; the bookmarklet sends it as column F. If it isn't running, column F is left empty |
| `setpublished.sh` | Appends a published-article row to the author's content inventory |
| Ledger Worker (separate, private) | A Cloudflare Worker + D1 database that Code.gs forwards captures to when `LEDGER_API_URL` is set; it mirrors status columns H–K back into the Sheet hourly |

Paths such as the asset folder (`IMAGES_BASE` in `watch-images.py`, `DEST` in `setimage.sh`) and the content inventory (`INDEX` in `setpublished.sh`) are the author's; change them for your own setup.

## Deploying changes

```bash
npm run deploy
```

1. Builds the bookmarklet (`build-bookmarklet.sh`, token and URL from `.credentials`) and copies it to the clipboard
2. Copies `watch-images.py`, `image-title-server.py` and `setpublished.sh` to `~/.local/bin/`
3. Restarts the `image-watch` and `image-title-server` systemd user services

## Watch script setup

```bash
cp watch-images.py ~/.local/bin/watch-images
chmod +x ~/.local/bin/watch-images
cp .image-watch-config.template ~/.image-watch-config
alias setimage="$HOME/dev/oat-creditline/setimage.sh"   # add to ~/.bashrc or ~/.zshrc

mkdir -p ~/.config/systemd/user
cp image-watch.service image-title-server.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now image-watch image-title-server
systemctl --user status image-watch
```

## File routing

`~/.image-watch-config` holds one line, for example `SECTION=water-series/part-09`. Each image lands in `<asset folder>/<SECTION>/<imageStem>/`, with its provenance files beside it. The watcher deletes the `.meta.json` once it has written them.

Files that don't match camelCase (for example `Screenshot 2026-04-17.png` or `unsplash-abc123.jpg`) are ignored. Moves are logged to `~/.image-watch.log`.

```bash
setimage water 9      # SECTION=water-series/part-09, title set to that part
setimage water        # SECTION=water-series
```

Change the section at any time; no restart is needed.

## Ledger mirror

When `LEDGER_API_URL` (and `LEDGER_API_TOKEN`) are set in Script Properties, `doGet` also POSTs each capture to `<LEDGER_API_URL>/captures/image`. A ledger outage never blocks Sheet logging. The Worker's own hourly Cron Trigger refreshes columns H–K for rows it recognises by Source URL and appends rows the Sheet lacks.

`syncFromLedger()` in Code.gs did this from an Apps Script time-driven trigger until that trigger's auth expired silently; it is kept, unwired, as a manual fallback (Run ▶ in the editor).
