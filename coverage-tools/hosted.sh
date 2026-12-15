#!/usr/bin/env bash
set -euo pipefail
repo="$(git rev-parse --show-toplevel)"
tools="$repo/coverage-tools"
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT
printf 'Checkout: %s\n' "$(git rev-parse HEAD)"
google-chrome --version
node "$tools/report.cjs" stage "$repo" "$tmp/stage"
cat > "$tmp/run.sh" <<'SH'
set -euo pipefail
cd "$1"
PATINA_COVERAGE_OUT="$PWD/model.json" node --require ./coverage-preload.cjs tests/model.test.mjs
PATINA_COVERAGE_OUT="$PWD/build.json" node --require ./coverage-preload.cjs scripts/build.mjs
PATINA_COVERAGE_OUT="$PWD/server-defaults.json" node --require ./coverage-preload.cjs preview-boundaries.mjs
PATINA_COVERAGE_OUT="$PWD/server.json" node --require ./coverage-preload.cjs server.mjs --host 127.0.0.1 --port 4187 > "$2/server.log" 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
origin=http://127.0.0.1:4187
url="$origin/tests/coverage-targeted.html"
ready=0
req() { curl --disable --noproxy '*' --max-time 2 "$@"; }
for attempt in {1..40}; do
  if req -fsS "$url" >/dev/null 2>&1; then ready=1; break; fi
  sleep 0.25
done
if [[ $ready != 1 ]]; then cat "$2/server.log"; exit 1; fi
req -fsS "$origin/tests/coverage-regression.html" >/dev/null
test "$(req -sS -o /dev/null -w '%{http_code}' -I "$origin/")" = 200
test "$(req -fsS -o "$2/license.txt" -w '%{content_type}' "$origin/LICENSE")" = application/octet-stream
grep -q 'MIT License' "$2/license.txt"
test "$(req -sS -o /dev/null -w '%{http_code}' "$origin/not-present")" = 404
test "$(req -sS -o /dev/null -w '%{http_code}' -X POST "$origin/")" = 405
timeout 70s node "$3" "$url" "$2/profile" > "$2/dom.html"
timeout 70s node "$3" "$origin/tests/coverage-regression.html" "$2/regression-profile" > "$2/regression-dom.html"
kill -TERM "$server"
wait "$server"
trap - EXIT
SH
sudo unshare --net -- bash -euc '
  ip link set dev lo up
  exec setpriv --reuid="$1" --regid="$2" --clear-groups --no-new-privs \
    env -i PATH="$3" HOME="$4" bash "$4/run.sh" "$4/stage" "$4" "$5"
' _ "$(id -u)" "$(id -g)" "$PATH" "$tmp" "$repo/tests/browser-wall-clock.cjs"
node "$tools/report.cjs" report "$tmp/stage" "$tmp/dom.html" "$tmp/regression-dom.html" "$tmp/coverage.json"
