#!/bin/sh
# Builds the zip for Edge Add-ons: the Chrome package, made by
# scripts/package-extension.sh, with four sentences that say "Chrome" saying
# "Microsoft Edge". Microsoft's policy 1.1.2 doesn't let an extension name other
# browsers. Nothing else differs. docs/store/edge/checklist.md has the rest.
#
# It works in a copy, so a Chrome zip already in dist/ is never replaced.
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' extension/manifest.json)
name="creditline-$version-edge.zip"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -Rp extension scripts "$work"
node -e '
  const fs = require("fs"), path = require("path");
  // A sentence that has changed stops the script, so it is not forgotten here.
  const say = (file, sentences) => {
    const full = path.join(process.argv[1], "extension", file);
    let text = fs.readFileSync(full, "utf8");
    for (const s of sentences) {
      if (text.split(s).length !== 2) throw new Error(`extension/${file} should say this once: ${s}`);
      text = text.replace(s, s.replace("Chrome", "Microsoft Edge"));
    }
    fs.writeFileSync(full, text);
  };
  say("background.js", ["Chrome couldn\\u2019t save the image (\x27 +", "Chrome couldn\\u2019t save the image (cancelled)"]);
  say("options.html", ["Chrome can only save inside Downloads", "Chrome asks to let CreditLine"]);' "$work"
sh "$work/scripts/package-extension.sh" > /dev/null
mkdir -p dist
mv "$work/dist/creditline-$version.zip" "dist/$name"
echo "Wrote dist/$name"
