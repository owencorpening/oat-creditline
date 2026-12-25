#!/bin/sh
# Runs Mozilla's checks on the Firefox package. Make it first: npm run package:firefox
# Errors fail; the expected warnings are explained in docs/firefox-port.md.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' extension/manifest.json)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
unzip -q "dist/creditline-$version-firefox.zip" -d "$work"
npx --yes web-ext@10.10.0 lint --no-config-discovery --source-dir "$work"
