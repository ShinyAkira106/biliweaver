#!/bin/sh
# Runs the automatic Ardia check (scripts/ardia-compare.js) with the version this repository
# expects, then prints the one line result and saves the files next to each other:
#   scripts/ardia-check.sh [output folder] [video id]   (default: the system temp folder, BV1TtHCzzEYR)
# Needs Ardia open with "Let programs control Ardia" on.
set -e
root="$(git rev-parse --show-toplevel)"
test "$root" = "$(pwd)" || { echo "Run this from the repository folder: $root" >&2; exit 1; }
test -f manifest.json && test -f scripts/ardia-compare.js
out="${1:-${TMPDIR:-/tmp}}"
test -d "$out"
video="${2:-}"
version="$(node -p "require('./manifest.json').version")"
stamp="$(date +%Y%m%d-%H%M%S)"
script="$(mktemp "${TMPDIR:-/tmp}/ardia-check.XXXXXX")"
trap 'rm -f "$script"' EXIT
{ printf 'const EXPECTED_VERSION = "%s";\n' "$version"; test -z "$video" || printf 'const TEST_VIDEO_ID = "%s";\n' "$video"; cat scripts/ardia-compare.js; } > "$script"
full="$out/biliweaver-ardia-$version-$stamp.json"
ardia browse script "$script" --timeout 600s --out "$full" > /dev/null
node -e '
const fs = require("fs");
const file = process.argv[1];
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const summaryFile = file.replace(/\.json$/, "-summary.json");
fs.writeFileSync(summaryFile, JSON.stringify(data.summary, null, 2));
console.log(data.summary.line);
console.log("summary: " + summaryFile);
console.log("full report: " + file);
' "$full"
