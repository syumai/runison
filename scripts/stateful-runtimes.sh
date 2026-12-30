#!/bin/sh
# Temporary until the Ruby and PHP Interpreter exports ship on npm.
set -eu
cd "$(dirname "$0")/.."
revision=3ff058dee9ebc065769dcfe40cf67f4ba953c8ca
dest="$PWD/sandbox/.runtime"
if [ -f "$dest/$revision" ] && [ -f "$dest/php/worker.js" ] && [ -f "$dest/ruby/worker.js" ]; then exit 0; fi
mkdir -p tmp "$dest"
src=$(mktemp -d "$PWD/tmp/runtime.XXXXXXXX")
trap 'rm -rf "$src"' EXIT
cd "$src"
git init -q
git fetch -q --depth=1 https://github.com/syumai/sandbox-workers.git "$revision"
git checkout -q --detach "$revision"
pnpm install --frozen-lockfile
node scripts/fetch-languages.mjs
node --stack-size=4096 --max-old-space-size=8192 scripts/meter-languages.mjs ruby php
for pkg in @sandbox-engines/core @sandbox-workers/core @sandbox-workers/interpreter; do
  pnpm --filter "$pkg" run build
done
sed 's/\["javascript", "python", "perl", "ruby", "php"\]/["ruby", "php"]/' scripts/build-packages.mjs > scripts/build-selected.mjs
node scripts/build-selected.mjs
for lang in ruby php; do
  mkdir -p "$dest/$lang"
  cp -R "packages/$lang/dist/." "$dest/$lang/"
done
touch "$dest/$revision"
