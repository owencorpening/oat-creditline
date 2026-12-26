#!/usr/bin/env bash
# Tests bin/release and the store zip in temporary clones. Run: npm run test:release
# (Not part of npm test, because bin/release runs npm test.)
# shellcheck disable=SC2034  # variables used inside the text that ok() evaluates
#
# Nothing here can reach GitHub, npm or a store: origin is a local bare
# repository, git may only use local files (GIT_ALLOW_PROTOCOL), and gh, npm and
# the programs that open a web address are stand-ins that write down each call.
# A pushed tag or any call that isn't expected fails the run.
# REAL_NPM=1 uses the real npm in the first dry run and prints that run's output.
set -uo pipefail
SRC=$(cd "$(dirname "$0")/.." && pwd); W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_ALLOW_PROTOCOL=file GIT_TERMINAL_PROMPT=0
unset GH_TOKEN GITHUB_TOKEN GH_REPO
export FORBIDDEN=$W/forbidden TMPDIR=$W/tmp REAL_NPM_PATH; REAL_NPM_PATH=$(command -v npm)
mkdir "$W/fake" "$TMPDIR"; : > "$FORBIDDEN"
fails=0
ok() { if eval "$2"; then echo "  PASS  $1"; else echo "  FAIL  $1"; fails=$((fails + 1)); tail -15 "$W/log" | sed 's/^/        /'; fi; }

# The stand-in gh. Its merge happens in the bare origin.
cat > "$W/fake/gh" <<'GH'
#!/usr/bin/env bash
echo "gh $*" >> "$GH_LOG"
branch() { git -C "$GH_ORIGIN" for-each-ref --format='%(refname:short)' 'refs/heads/release-*'; }
case "$1 $2" in
  "pr list") [ ! -e "$GH_LOG.open" ] || echo https://github.test/pull/9 ;;
  "pr create") [ -z "${GH_CREATE_FAILS:-}" ] || { echo "create refused" >&2; exit 1; }
    while [ $# -gt 0 ]; do [ "$1" != --body-file ] || cp "$2" "$GH_LOG.body"; shift; done
    touch "$GH_LOG.open"; echo https://github.test/pull/9 ;;
  "pr checks") [ -z "${GH_NO_CHECKS:-}" ] || { echo "no checks reported on the branch"; exit 1; }
    [ -z "${GH_CHECK_FAILS:-}" ] || { echo "jest fail"; exit 1; } ;;
  "pr merge") [ -z "${GH_MERGE_FAILS:-}" ] || { echo "merge refused"; exit 1; }
    t=$(mktemp -d); git clone -q "$GH_ORIGIN" "$t" && cd "$t" && git merge -q --no-ff -m "Merge pull request #9" "origin/$(branch)" && git push -q origin HEAD:master; rm -rf "$t" "$GH_LOG.open" ;;
  "pr view") git -C "$GH_ORIGIN" rev-parse master ;;
  *) echo "gh $*" >> "$FORBIDDEN"; exit 1 ;;
esac
GH
cat > "$W/fake/npm" <<'NPM'
#!/usr/bin/env bash
echo "npm $*" >> "$GH_LOG"
[ -z "${REAL_NPM:-}" ] || exec "$REAL_NPM_PATH" "$@"
case "$*" in
  ci) ;;
  test) [ -z "${NPM_TEST_FAILS:-}" ] || { echo "BROKEN test"; exit 1; }
    [ -z "${NPM_TEST_WAITS:-}" ] || { touch "$GH_LOG.waiting"; /bin/sleep 30; } ;;
  *) echo "npm $*" >> "$FORBIDDEN"; exit 1 ;;
esac
NPM
for c in curl wget npx xdg-open open google-chrome firefox; do
  printf '#!/bin/sh\necho "%s $*" >> "$FORBIDDEN"; exit 1\n' "$c" > "$W/fake/$c"
done
printf '#!/bin/sh\n' > "$W/fake/sleep"
chmod +x "$W"/fake/*; export PATH="$W/fake:$PATH"

# A fresh clone of this checkout's files on master, with v1.0.0 as the last tag.
n=0
fresh() {
  n=$((n + 1)); R=$W/clone$n; export GH_LOG=$W/$n.gh GH_ORIGIN=$W/$n.git; : > "$GH_LOG"
  mkdir "$R"; (cd "$SRC" && git ls-files -co --exclude-standard -z | xargs -0 tar cf -) | tar xf - -C "$R"
  cd "$R" || exit 1; git init -q -b master
  # An entry of its own: just after a release, "Unreleased" is empty.
  awk '/^## /{on = ($0 == "## Unreleased"); print; if (on) print "\n- Something to release.\n"; next} !on' CHANGELOG.md > "$W/changelog"; cat "$W/changelog" > CHANGELOG.md
  git add -A; git commit -qm start; git tag v1.0.0
  git clone -q --bare . "$GH_ORIGIN"
  printf '#!/bin/sh\nwhile read -r old new ref; do case $ref in refs/tags/*) echo "push $ref" >> "$FORBIDDEN"; exit 1 ;; esac; done\n' > "$GH_ORIGIN/hooks/pre-receive"
  chmod +x "$GH_ORIGIN/hooks/pre-receive"
  git remote add origin "$GH_ORIGIN"; git fetch -q; git branch -qu origin/master
  mkdir dist; echo old > dist/old.zip
  snapshot
}
# Everything a refused run must leave alone: branch, commits, tags, files, worktrees, origin, dist/, temp files.
state() {
  git branch --show-current; git for-each-ref; git status --porcelain; git worktree list --porcelain; git stash list
  git -C "$GH_ORIGIN" for-each-ref; ls dist; left
}
# Temporary folders bin/release left behind. (The real npm test keeps a cache there too.)
left() { find "$TMPDIR" -maxdepth 1 -name "release.*"; }
snapshot() { BEFORE=$(state); }
rel() { bin/release "$@" > "$W/log" 2>&1; code=$?; }
commit() { git add -A; git commit -qm "$1"; git push -q origin master; snapshot; }
same='[ "$(state)" = "$BEFORE" ]'
# refuses <name> <text it must print>: it failed, said why, opened nothing and left everything as it was.
refuses() { ok "refuses: $1" "[ $code -ne 0 ] && grep -qF -- \"$2\" \"\$W/log\" && $same && ! grep -q 'pr create' \"\$GH_LOG\""; }
json() { node -p "const p = JSON.parse(require('fs').readFileSync('$1', 'utf8')); $2"; }
edit() { node -e 'const fs = require("fs"), [f, code] = process.argv.slice(1), p = JSON.parse(fs.readFileSync(f, "utf8")); eval(code); fs.writeFileSync(f, JSON.stringify(p, null, 2) + "\n")' "$1" "$2"; }

NOW=$(cd "$SRC" && json package.json p.version)
NEXT=$(awk -F. '{print $1"."$2+1".0"}' <<< "$NOW")

echo "== No way out"
fresh
ok "origin is a local folder, and git refuses any other kind" "[ \"\$(git remote get-url origin)\" = \"\$GH_ORIGIN\" ] && ! git ls-remote https://github.com/owencorpening/oat-creditline.git > \"\$W/log\" 2>&1 && grep -q 'not allowed' \"\$W/log\""
ok "gh and npm are the stand-ins" "[ \"\$(command -v gh)\$(command -v npm)\" = \"\$W/fake/gh\$W/fake/npm\" ]"
git tag probe; git push -q origin probe > "$W/log" 2>&1
ok "a pushed tag is refused and noticed" "grep -q refs/tags/probe \"\$FORBIDDEN\" && [ -z \"\$(git -C \"\$GH_ORIGIN\" tag -l probe)\" ]"
: > "$FORBIDDEN"

echo "== Dry run"
fresh; if [ -n "${REAL_NPM:-}" ]; then rel --dry-run "$NEXT"; sed "s#$R#<repo>#g" "$W/log"; else rel --dry-run "$NEXT"; fi
unset REAL_NPM
ok "it finishes and only adds the zip to dist/" "[ $code = 0 ] && [ -f dist/creditline-$NEXT.zip ] && rm dist/creditline-$NEXT.zip && $same"
ok "it asks GitHub for nothing" "! grep -q '^gh' \"\$GH_LOG\""

echo "== Full run"
fresh; DAY=$(date +%F); rel "$NEXT"; DAYS="$DAY|$(date +%F)" # both, in case midnight passes
M=$(git -C "$GH_ORIGIN" rev-parse master); Z=dist/creditline-$NEXT.zip
ok "it finishes on a clean, merged master with no branch or worktree left" "[ $code = 0 ] && [ \"\$(git rev-parse HEAD)\" = $M ] && [ -z \"\$(git status --porcelain)\" ] && [ \"\$(git branch | wc -l)\" = 1 ] && [ \"\$(git worktree list | wc -l)\" = 1 ] && [ -z \"\$(left)\" ] && [ \"\$(git -C \"\$GH_ORIGIN\" for-each-ref refs/heads | wc -l)\" = 1 ]"
ok "the version is in all four places" "[ \"\$(json extension/manifest.json p.version) \$(json package.json p.version) \$(json package-lock.json 'p.version + \" \" + p.packages[\"\"].version')\" = '$NEXT $NEXT $NEXT $NEXT' ]"
ok "nothing else changed" "[ \"\$(git diff --name-only v1.0.0 HEAD | paste -sd' ')\" = 'CHANGELOG.md RELEASE_NOTES.md extension/manifest.json package-lock.json package.json' ] && [ \"\$(git diff --numstat v1.0.0 HEAD -- package-lock.json extension/manifest.json package.json | cut -f1 | paste -sd' ')\" = '1 2 1' ]"
ok "the changelog has a dated section under an empty Unreleased" "sed -n '/^## /p' CHANGELOG.md | head -2 | paste -sd' ' | grep -qE '^## Unreleased ## $NEXT \(($DAYS)\)\$' && [ \"\$(awk '/^## /{on = (\$2 == \"$NEXT\"); next} on && NF' CHANGELOG.md)\" = '- Something to release.' ]"
ok "the release notes and the pull request have that section only" "[ \"\$(grep -v '^<!--' RELEASE_NOTES.md | grep .)\" = \"\$(printf '# CreditLine $NEXT\n- Something to release.')\" ] && [ \"\$(cat \"\$GH_LOG.body\")\" = '- Something to release.' ] && grep -q 'pr create --base master --head release-$NEXT --title Release $NEXT' \"\$GH_LOG\""
ok "the tests ran before the pull request, and one merge followed" "[ \"\$(grep -oE 'npm test|pr create|pr merge' \"\$GH_LOG\" | paste -sd,)\" = 'npm test,pr create,pr merge' ]"
ok "the zip holds this version, and its size and checksum are printed" "[ \"\$(unzip -p $Z manifest.json | node -p 'JSON.parse(require(\"fs\").readFileSync(0)).version')\" = $NEXT ] && grep -q \"\$(wc -c < $Z | tr -d ' ') bytes .*SHA-256 \$(sha256sum $Z | cut -d' ' -f1)\" \"\$W/log\""
ok "every file in the zip is as it is on master" "mkdir \$W/unzipped && unzip -q $Z -d \$W/unzipped && (cd \$W/unzipped && find . -type f | while read -r f; do cmp \"\$f\" \"\$R/extension/\$f\" || exit 1; done)"
ok "the steps are numbered 1 to 5, and the tag command has the merge commit" "[ \"\$(grep -oE '^[0-9]+\. ' \"\$W/log\" | tr -d '. \n')\" = 12345 ] && grep -qx '     git tag v$NEXT $M' \"\$W/log\" && grep -qx '     git push origin v$NEXT' \"\$W/log\""
cat > "$W/fields.js" <<'JS'
// Every field in listing.md's two tabs must be printed under its tab with the exact text.
const fs = require('fs'), log = fs.readFileSync(process.argv[2], 'utf8'), missing = [];
const md = fs.readFileSync('docs/store/listing.md', 'utf8');
const indent = (s) => s.replace(/^(?=.)/gm, '     ');
let blocks = 0;
for (const tab of md.split(/^## /m).filter((s) => / tab\n/.test(s.slice(0, 60)))) {
  const name = tab.split('\n')[0].replace(/ tab$/, '');
  const start = log.indexOf(`--- ${name} ---`), next = log.indexOf('\n   --- ', start + 5), shown = log.slice(start, next);
  if (start < 0) missing.push(name);
  for (const part of tab.split(/^### /m).slice(1)) {
    if (/^(Name|Short description)\n/.test(part)) continue; // the dashboard reads them from the zip
    if (!shown.includes('[')) missing.push(part.split('\n')[0]);
    for (const [, text] of part.matchAll(/^```\w*\n([\s\S]*?)\n```/gm)) { blocks++; if (!shown.includes(']' + '\n' + indent(text)) && !shown.includes('tag)\n' + indent(text))) missing.push(text.slice(0, 60)); }
  }
}
const m = JSON.parse(fs.readFileSync('extension/manifest.json', 'utf8'));
for (const p of m.permissions) if (!log.includes(`\n   [${p}]`)) missing.push(p);
const checklist = fs.readFileSync('docs/store/checklist.md', 'utf8');
if (!log.includes(/```text\n([\s\S]*?)```/.exec(checklist)[1].trim().split('\n')[0].trim())) missing.push('test instructions');
console.log(blocks, 'blocks; missing:', missing);
process.exit(blocks > 5 && !missing.length ? 0 : 1);
JS
ok "every store field is printed with its exact text" "node \"\$W/fields.js\" \"\$W/log\" > \"\$W/fields\" || { cat \"\$W/fields\"; false; }"
ok "every picture it names exists" "[ \"\$(sed -n '/--- Graphics/,/--- Distribution/s/.*: \(\/.*\)/\1/p' \"\$W/log\" | while read -r f; do [ -f \"\$f\" ] && echo x; done | wc -l)\" = 3 ]"
snapshot; rel "$NEXT"
ok "run again: the steps, without a second pull request" "[ $code = 0 ] && $same && grep -q 'git tag v$NEXT $M' \"\$W/log\" && [ \$(grep -c 'pr create' \"\$GH_LOG\") = 1 ]"

echo "== The zip"
cp "$Z" "$W/a.zip"; find extension -exec touch -d '2001-02-03 04:05:06' {} +; chmod 600 extension/*.js
(umask 077; TZ=Asia/Tokyo sh scripts/package-extension.sh > "$W/log" 2>&1)
ok "made again at another time, in another time zone, it is the same byte for byte" "cmp $Z \"\$W/a.zip\""
chmod 644 extension/*.js; cp -R extension scripts "$W/unzipped"; (cd "$W/unzipped" && sh scripts/package-extension.sh > /dev/null)
ok "made in another folder, too" "cmp \"\$W/unzipped/$Z\" \"\$W/a.zip\""

echo "== Refusals before it starts"
fresh
for v in 2 2.1 2.1.0.1 2.01.0 2.1.0-beta x ''; do rel "$v"; refuses "the version \"$v\"" "$([ -n "$v" ] && echo "isn't a version like" || echo Usage)"; done
rel; ok "no version: shows the usage" "[ $code = 2 ] && grep -q Usage \"\$W/log\""
rel --force "$NEXT"; ok "an unknown option: shows the usage" "[ $code = 2 ] && grep -q Usage \"\$W/log\" && $same"
rel 0.0.9; refuses "a lower version" "lower than the present version"
echo x >> README.md; snapshot; rel "$NEXT"; refuses "a changed file" "uncommitted changes"; git checkout -q README.md
echo x > new.txt; snapshot; rel "$NEXT"; refuses "a new file" "uncommitted changes"; rm new.txt
git switch -qc other; snapshot; rel "$NEXT"; refuses "the wrong branch" "releases are made from master"; git switch -q master; git branch -qD other
git switch -q --detach; snapshot; rel "$NEXT"; refuses "no branch at all" "releases are made from master"; git switch -q master
git branch "release-$NEXT"; snapshot; rel "$NEXT"; refuses "a local branch of that name" "already a local branch"; git branch -qD "release-$NEXT"
git tag "v$NEXT"; snapshot; rel "$NEXT"; refuses "a tag that exists here" "already tagged"; git tag -d "v$NEXT" > /dev/null
git -C "$GH_ORIGIN" tag "v$NEXT"; git fetch -q --tags; git tag -d "v$NEXT" > /dev/null
rel "$NEXT"; ok "refuses: a tag that exists only on GitHub" "[ $code -ne 0 ] && grep -q 'already tagged' \"\$W/log\" && ! grep -q 'pr create' \"\$GH_LOG\""
fresh; echo x >> README.md; git commit -qam ahead; snapshot; rel "$NEXT"; refuses "commits that aren't on GitHub" "push them first"
fresh; OLD=$(git rev-parse HEAD); echo x >> README.md; commit newer; git reset -q --hard "$OLD"; echo y >> PRIVACY.md; git commit -qam mine; snapshot
rel "$NEXT"; refuses "a master that has gone its own way" "couldn't fast-forward"
git reset -q --hard "$OLD"; rel --dry-run "$NEXT"
ok "behind GitHub: it catches up first, and releases what is there" "[ $code = 0 ] && [ \"\$(git rev-parse HEAD)\" = \"\$(git -C \"\$GH_ORIGIN\" rev-parse master)\" ] && [ -z \"\$(git status --porcelain)\" ]"
fresh; sed -i '/^- Something to release\.$/d' CHANGELOG.md; commit empty; rel "$NEXT"; refuses "an empty Unreleased" "nothing to release"
sed -i 's/^## Unreleased$/&\n\n### Fixed\n/' CHANGELOG.md; commit headings; rel "$NEXT"; refuses "an Unreleased with headings only" "nothing to release"
fresh; edit package.json 'p.version = "9.9.9"'; commit differ; rel 10.0.0; refuses "version files that disagree" "don't agree"

echo "== Refusals while it checks"
fresh; NPM_TEST_FAILS=1 rel "$NEXT"; refuses "a failing test, with its output" "BROKEN test"
sed -i 's/^MAX_ZIP=[0-9]*/MAX_ZIP=1000/' bin/release; commit small; rel "$NEXT"; refuses "a zip that is too big" "over the limit of 1000"
fresh; echo x > extension/icons/extra.png; commit extra; rel "$NEXT"; refuses "a file too many in the zip" "icons/extra.png"
fresh; edit extension/manifest.json 'p.icons["32"] = "icons/icon32.png"'; commit named; rel "$NEXT"; refuses "a file the manifest names and the zip lacks" "icons/icon32.png"
fresh; echo '// x' > extension/new.js; sed -i '1s|^|importScripts("new.js");\n|' extension/background.js; commit forgot; rel "$NEXT"; refuses "a file a script uses and the zip lacks" "new.js"
fresh; edit extension/manifest.json 'p.description = "é".repeat(132)'; commit full; rel --dry-run "$NEXT"; ok "a short description of exactly 132 characters is fine" "[ $code = 0 ]"
fresh; edit extension/manifest.json 'p.description = "x".repeat(133)'; commit long; rel "$NEXT"; refuses "a short description over 132 characters" "short description is 133 characters"
fresh; edit extension/manifest.json 'p.name = "x".repeat(76)'; commit long; rel "$NEXT"; refuses "a name over 75 characters" "name is 76 characters"
# A real Ctrl+C goes to the whole process group, so the run gets a group of its own.
cat > "$W/ctrl-c.js" <<'JS'
const fs = require('fs'), [,, version, log, waiting, times] = process.argv, out = fs.openSync(log, 'w');
const p = require('child_process').spawn('bin/release', [version], { detached: true, stdio: ['ignore', out, out] });
const stop = () => { try { process.kill(-p.pid, 'SIGINT'); } catch {} };
const t = setInterval(() => { if (!fs.existsSync(waiting)) return; clearInterval(t); for (let i = 0; i < times; i++) setTimeout(stop, i * 5); }, 50);
p.on('exit', (code, signal) => { clearInterval(t); setTimeout(() => process.exit(signal ? 99 : code), 200); });
JS
for times in 1 12; do
  fresh; NPM_TEST_WAITS=1 node "$W/ctrl-c.js" "$NEXT" "$W/log" "$GH_LOG.waiting" $times; code=$?
  refuses "Ctrl+C during the tests, pressed $times times" "Nothing was changed."
done

echo "== Refusals once the pull request is open"
kept="[ \"\$(git rev-parse HEAD)\" = \"\$START\" ] && [ -z \"\$(git status --porcelain)\" ] && [ \"\$(git branch | wc -l)\" = 1 ] && [ \"\$(git worktree list | wc -l)\" = 1 ] && [ -z \"\$(left)\" ] && [ \"\$(git -C \"\$GH_ORIGIN\" rev-parse master)\" = \"\$START\" ]"
open='grep -q "open and not merged: https://github.test/pull/9" "$W/log"'
fresh; START=$(git rev-parse HEAD); GH_CREATE_FAILS=1 rel "$NEXT"
ok "a pull request that can't be opened: says to delete the branch" "[ $code -ne 0 ] && $kept && grep -q 'git push origin --delete release-$NEXT' \"\$W/log\""
fresh; START=$(git rev-parse HEAD); GH_CHECK_FAILS=1 rel "$NEXT"
ok "a failed check: not merged" "[ $code -ne 0 ] && $kept && $open && ! grep -q 'pr merge' \"\$GH_LOG\""
RELEASE_POLLS=2 GH_NO_CHECKS=1 rel "$NEXT"
ok "checks that never start: not merged" "[ $code -ne 0 ] && $kept && $open && grep -q 'never started' \"\$W/log\" && ! grep -q 'pr merge' \"\$GH_LOG\""
GH_MERGE_FAILS=1 rel "$NEXT"
ok "a refused merge: the pull request stays open" "[ $code -ne 0 ] && $kept && $open && grep -q 'merge refused' \"\$W/log\""
rel "$NEXT"
ok "then run again: it merges that one and carries on to the steps" "[ $code = 0 ] && [ \$(grep -c 'pr create' \"\$GH_LOG\") = 1 ] && grep -q \"git tag v$NEXT \$(git -C \"\$GH_ORIGIN\" rev-parse master)\" \"\$W/log\" && [ -f dist/creditline-$NEXT.zip ]"

ok "in all of this: no tag pushed, no release made, no store or web address called" "[ ! -s \"\$FORBIDDEN\" ] || { cat \"\$FORBIDDEN\"; false; }"
[ $fails = 0 ] && echo "All passed." || { echo "$fails failed."; exit 1; }
