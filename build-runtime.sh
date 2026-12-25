#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")"
base="$(pwd -P)"
case "$#" in
  0) mode=core ;;
  1) [[ "$1" == --full ]] || { echo 'Usage: bash build-runtime.sh [--full]' >&2; exit 64; }; mode=full ;;
  *) echo 'Usage: bash build-runtime.sh [--full]' >&2; exit 64 ;;
esac
node -e 'const [a,b]=process.versions.node.split(".").map(Number);if(a!==24||b<23)throw Error("Use Node >=24.23 and <25")'
out="$(mktemp -d "${TMPDIR:-/tmp}/da-runtime.XXXXXXXX")"
out="$(cd "$out" && pwd -P)"
printf 'Build directory %s\n' "$out"
pin="$(cut -d' ' -f1 candidate.sha256)"
revision="$(node -p "require('./candidate.json').revision")"
cd source/runtime-integration
node scripts/candidate.mjs --source-root "$base/source" --revision "$revision" --coverage combined-source --out "$out/descriptor.json"
cmp "$base/candidate.json" "$out/descriptor.json"
export npm_config_audit=false
npm ci --no-fund
node scripts/build.mjs --candidate "$out/descriptor.json" --candidate-sha256 "$pin" --out "$out/build"
node scripts/typecheck.mjs "$out/build"
npm --prefix "$out/build" ci --omit=dev --no-fund
export DA_RUNTIME_BUILD="$out/build"
npm run smoke
node --test test/identity.test.mjs test/runtime.test.mjs
node scripts/deploy.mjs "$out/build" "$out/deploy"
unset DA_RUNTIME_BUILD
cp "$base/LICENSE" "$base/NOTICE.md" "$out/deploy/"
cd "$out/deploy"
npm ci --omit=dev --no-fund
npm run smoke
node --test test/identity.test.mjs test/runtime.test.mjs
if [[ "$mode" == full ]]; then
  result=0
  (cd "$base/source/runtime-integration" && DA_RUNTIME_BUILD="$out/build" node --test test/exceljs.test.mjs) || result=1
  node --test test/exceljs.test.mjs || result=1
  exit "$result"
fi
printf 'Runtime example and core tests passed. Workbook tests require --full.\nStandalone example at %s/deploy\n' "$out"
