#!/bin/sh
# Builds the Chrome Web Store upload zip for the extension in extension/.
# Only the files Chrome needs go in; the extension's README stays out.
# The same files give the same zip, byte for byte, whenever and wherever it is
# made: it works on a copy with one fixed date and fixed permissions, and lists
# the files in a fixed order. (Another version of zip may compress differently.)
# Optional argument: a release tag (vX.Y.Z), which must match the version.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' extension/manifest.json)
[ -n "$version" ] || { echo "Could not read version from extension/manifest.json" >&2; exit 1; }
tag="${1:-}"
if [ -n "$tag" ] && [ "$tag" != "v$version" ]; then
  echo "Tag $tag doesn't match extension/manifest.json version $version" >&2
  exit 1
fi
mkdir -p dist
out="$PWD/dist/creditline-$version.zip"
rm -f "$out"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
(cd extension && cp -R manifest.json background.js capture.js embed.js options.html options.js credits.html credits.js signed.js icons "$work")
cd "$work"
export TZ=UTC LC_ALL=C
find . -type f -exec chmod 644 {} + -exec touch -t 202001010000 {} +
find . -type f | sed 's|^\./||' | sort | zip -q -X "$out" -@
echo "Wrote dist/creditline-$version.zip"
