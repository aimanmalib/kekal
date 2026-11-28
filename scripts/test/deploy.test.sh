#!/usr/bin/env bash
# Tests deploy/uptime.sh and deploy/smoke.sh against a local static server (python3 http.server), plus `bash -n` on every deploy script.
# Needs curl and python3 with PyYAML. Prints "deploy tests: OK" when every case passes.
#   UPTIME_SCRIPT=FILE  test another copy of the script (used to prove the tests fail when it checks nothing)
set -euo pipefail
while read -r v; do unset "$v"; done < <(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p')

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
UPTIME="${UPTIME_SCRIPT:-$ROOT/deploy/uptime.sh}"
SMOKE="${SMOKE_SCRIPT:-$ROOT/deploy/smoke.sh}"   # SMOKE_SCRIPT=FILE: same idea for deploy/smoke.sh
T="$(mktemp -d)"
SRV=""
cleanup() { [ -n "$SRV" ] && kill "$SRV" 2>/dev/null; rm -rf "$T"; }
trap cleanup EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }
python3 -c "import yaml" 2>/dev/null || fail "python3 PyYAML missing (pip install pyyaml)"
pass() { echo "ok - $*"; }

for f in "$ROOT"/deploy/*.sh; do bash -n "$f" || fail "syntax: $f"; done
pass "deploy scripts parse"

# The proxy route template fills to valid YAML with no placeholder left, and pages carry no-transform.
sed -e 's|@DOMAIN@|kekal.example.com|g' -e 's|@CERT_RESOLVER@|le|g' -e 's|@CONNECT_SRC@||g' \
  "$ROOT/deploy/traefik.yaml.tmpl" >"$T/route.yaml"
! grep -q '@[A-Z_]*@' "$T/route.yaml" || fail "placeholder left in the route"
python3 - "$T/route.yaml" <<'PY' || fail "route is not the expected YAML"
import sys, yaml
h = yaml.safe_load(open(sys.argv[1]))["http"]
r, m = h["routers"], h["middlewares"]
assert "kekal-nocache" in r["kekal"]["middlewares"] and "kekal-compress" in r["kekal"]["middlewares"]
assert "kekal-nocache" not in r["kekal-static"]["middlewares"]
assert "no-transform" in m["kekal-nocache"]["headers"]["customResponseHeaders"]["Cache-Control"]
csp = m["kekal-headers"]["headers"]["contentSecurityPolicy"]
assert "frame-ancestors 'none'" in csp
connect = next(d for d in csp.split(";") if d.strip().startswith("connect-src")).split()
assert "ws://localhost:*" in connect and "http://localhost" in connect, "Mobile Wallet Adapter needs the phone's local wallet socket"
assert h["services"]["kekal-svc"]["loadBalancer"]["servers"][0]["url"].startswith("http://kekal-web:")
PY
pass "route template: valid YAML, pages no-transform, static assets keep their caching"

mkdir -p "$T/www/api"
echo '<!doctype html><title>x</title>' >"$T/www/index.html"
PORT=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$T/www" >/dev/null 2>&1 &
SRV=$!
for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.1; done

# The notifier writes "<level> <text>" lines so the cases can count alerts.
printf '#!/bin/sh\necho "$2 $1" >> "%s"\n' "$T/sent" >"$T/notify"
chmod +x "$T/notify"
: >"$T/sent"
run() {  # $1 = epoch seconds
  UPTIME_URL="http://127.0.0.1:$PORT" UPTIME_STATE="$T/state" UPTIME_NOTIFY="$T/notify" UPTIME_NOW="$1" \
    UPTIME_CONTAINER=kekal-uptime-test-none bash "$UPTIME"
}
alerts() { grep -c "^$1 " "$T/sent" 2>/dev/null || true; }
DAY=1764000000

health() { printf '%s' "$1" >"$T/www/api/health"; }

health '{"ok":true,"program":"not_deployed"}'
run $DAY; run $((DAY + 300))
[ "$(alerts warn)" = 0 ] || fail "healthy site raised an alert"
pass "healthy site: no alert"

health '{"ok":false}'
run $((DAY + 600))
[ "$(alerts warn)" = 0 ] || fail "alert after a single failure"
run $((DAY + 900))
[ "$(alerts warn)" = 1 ] || fail "ok:false with HTTP 200 did not alert after two runs"
grep -q 'ok:false' "$T/sent" || fail "alert does not say what failed"
run $((DAY + 1200))
[ "$(alerts warn)" = 1 ] || fail "alert repeated while still down"
pass "200 with ok:false alerts once after two failures"

health '{"ok":true}'
run $((DAY + 1500))
[ "$(alerts info)" = 1 ] || fail "no recovery line"
pass "recovery reported once"

rm "$T/www/api/health"
run $((DAY + 1800)); run $((DAY + 2100))
[ "$(alerts warn)" = 2 ] || fail "a new outage with a different cause did not alert"
grep -q '/api/health=404' "$T/sent" || fail "missing health page not reported"
pass "missing health page alerts"

# Demo funds below web.health.minRuns: one warn a day naming the key; null and healthy counts stay quiet.
MIN=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["web"]["health"]["minRuns"])' "$ROOT/config/app.json")
health '{"ok":true}'; run $((DAY + 2400))
before=$(alerts warn)
health "{\"ok\":true,\"runsLeft\":{\"demoSeller\":$MIN,\"relayer\":null}}"
run $((DAY + 2700))
[ "$(alerts warn)" = "$before" ] || fail "warned with runs at the minimum or unknown"
health "{\"ok\":true,\"runsLeft\":{\"demoSeller\":$((MIN - 1)),\"relayer\":$((MIN * 9))}}"
run $((DAY + 3000)); run $((DAY + 3300))
[ "$(alerts warn)" = $((before + 1)) ] || fail "low demo funds did not warn exactly once"
grep -q 'demoSeller under' "$T/sent" || fail "low-funds warn does not name the key"
grep 'demoSeller under' "$T/sent" | grep -q relayer && fail "low-funds warn names a key that is fine"
run $((DAY + 86400))
[ "$(alerts warn)" = $((before + 2)) ] || fail "low demo funds not repeated the next day"
pass "low demo funds: one warn a day naming the key"

# deploy/smoke.sh with a stand-in `docker` (logs its calls) and the static server playing the container.
mkdir -p "$T/bin"
printf '#!/bin/sh\necho "$*" >> "%s"\n[ "$1" = inspect ] && echo 127.0.0.1\nexit 0\n' "$T/docker.log" >"$T/bin/docker"
chmod +x "$T/bin/docker"
for p in $(python3 -c 'import json,sys; print(" ".join(json.load(open(sys.argv[1]))["smoke"]["paths"]))' "$ROOT/config/deploy.json"); do
  [ "$p" = / ] || { mkdir -p "$(dirname "$T/www${p}")"; echo x >"$T/www${p}"; }
done
smoke() { : >"$T/docker.log"; PATH="$T/bin:$PATH" SMOKE_HOST=127.0.0.1 SMOKE_PORT="$PORT" SMOKE_TIMEOUT=2 bash "$SMOKE" kekal:test >/dev/null 2>&1; }
cleaned() { grep -q '^rm -fv kekal-smoke-' "$T/docker.log" && grep -q '^volume rm kekal-smoke-' "$T/docker.log"; }

health '{"ok":true,"program":"not_deployed"}'
smoke || fail "smoke rejected a healthy image"
grep -q -- '--read-only' "$T/docker.log" || fail "smoke container is not read-only"
[ "$(grep -o -- '--network [^ ]*' "$T/docker.log" | sort -u)" = "--network bridge" ] \
  || fail "smoke container is not only on the default bridge (a shared network would expose it to the proxy)"
cleaned || fail "smoke left its container or volume behind"
pass "smoke: healthy image passes, isolated, cleaned up"

health '{"ok":false,"error":"data store unavailable"}'
! smoke || fail "smoke passed 200 with ok:false"
cleaned || fail "smoke did not clean up after a failure"
pass "smoke: 200 with ok:false fails"

health '{"ok":true}'
rm "$T/www/demo"
! smoke || fail "smoke passed with a page answering 404"
rm "$T/www/api/health"
! smoke || fail "smoke passed with no health page"
pass "smoke: missing page or health fails"

echo "deploy tests: OK"
