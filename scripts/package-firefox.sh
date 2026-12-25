#!/bin/sh
# Builds the zip for addons.mozilla.org: the Chrome package, made by
# scripts/package-extension.sh, with only what Firefox needs changed: the
# manifest, one more script, and four sentences that say "Chrome".
# docs/firefox-port.md says why.
set -eu
cd "$(dirname "$0")/.."
sh scripts/package-extension.sh
version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' extension/manifest.json)
out="dist/creditline-$version-firefox.zip"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp firefox/first.js "$work/firefox.js"
node -e '
  const fs = require("fs");
  const path = require("path");
  const work = process.argv[1];
  const m = JSON.parse(fs.readFileSync("extension/manifest.json", "utf8"));
  m.background = { scripts: ["firefox.js", "capture.js", "embed.js", "background.js"] };
  m.browser_specific_settings = { gecko: {
    id: "creditline@owensappliedthinking.com", // never change it once published
    strict_min_version: "153.0",
    data_collection_permissions: { required: ["none"] },
  } };
  fs.writeFileSync(path.join(work, "manifest.json"), JSON.stringify(m, null, 2) + "\n");

  // What people read. A sentence that has changed stops the script, so it is not forgotten here.
  const say = (file, changes) => {
    let text = fs.readFileSync(path.join("extension", file), "utf8");
    for (const [from, to] of changes) {
      if (text.split(from).length !== 2) throw new Error(`extension/${file} should say this once: ${from}`);
      text = text.replace(from, to);
    }
    fs.writeFileSync(path.join(work, file), text);
  };
  say("background.js", [
    ["Chrome couldn\\u2019t save the image (\x27 +", "Firefox couldn\\u2019t save the image (\x27 +"],
    ["Chrome couldn\\u2019t save the image (cancelled)", "Firefox couldn\\u2019t save the image (cancelled)"],
  ]);
  say("options.html", [
    ["Chrome can only save inside Downloads", "Firefox can only save inside Downloads"],
    ["Chrome asks to let CreditLine <strong>read and change your data on all websites</strong>", "Firefox asks to let CreditLine <strong>access your data for all websites</strong>"],
  ]);' "$work"
cp "dist/creditline-$version.zip" "$work/package.zip"
(cd "$work" && zip -q -X package.zip manifest.json firefox.js background.js options.html)
mv "$work/package.zip" "$out"
echo "Wrote $out"
