#!/bin/sh
# Builds the Chrome Web Store upload zip for the extension in extension/.
# Only the files Chrome needs go in; the extension's README stays out.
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
cd extension
zip -q -r -X "$out" manifest.json background.js capture.js embed.js options.html options.js credits.html credits.js signed.js icons
echo "Wrote dist/creditline-$version.zip"
