#!/usr/bin/env bash
set -euo pipefail

echo "▶ Building bookmarklet..."
BOOKMARKLET=$(./build-bookmarklet.sh)
if [[ -n "${DISPLAY:-}" ]] && command -v xclip >/dev/null && echo "$BOOKMARKLET" | xclip -selection clipboard >/dev/null 2>&1; then
  echo "$BOOKMARKLET" | xclip -selection primary >/dev/null 2>&1 || true
  echo "✅ Bookmarklet copied to clipboard"
else
  echo "$BOOKMARKLET" > /tmp/bookmarklet.txt
  echo "⚠️  No clipboard available — bookmarklet written to /tmp/bookmarklet.txt"
fi

echo "▶ Installing watch scripts..."
cp watch-images.py ~/.local/bin/watch-images
chmod +x ~/.local/bin/watch-images
echo "✅ Watcher installed to ~/.local/bin/"

echo "▶ Restarting the watcher..."
systemctl --user restart image-watch
echo "✅ Watcher restarted"

echo ""
echo "Done. Paste clipboard into your bookmark URL field."
