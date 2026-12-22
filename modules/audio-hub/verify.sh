#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"

PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

ENABLE_AIRPLAY="${ENABLE_AIRPLAY:-1}"
ENABLE_DLNA="${ENABLE_DLNA:-1}"
ENABLE_EQ="${ENABLE_EQ:-1}"

echo "=== Verifying Module: audio-hub (airplay=$ENABLE_AIRPLAY dlna=$ENABLE_DLNA eq=$ENABLE_EQ) ==="
if [ "$ENABLE_AIRPLAY" = "1" ]; then
  st=$(docker inspect -f "{{.State.Status}}" shairport-sync 2>/dev/null || echo "missing")
  [ "$st" = "running" ] && ok "Container shairport-sync is running" || fail "Container shairport-sync status=$st"
  ss -tln 2>/dev/null | grep -q ":7000 " \
    && ok "AirPlay 2 listening on port 7000" || fail "AirPlay 2 port 7000 not listening"
fi

if [ "$ENABLE_DLNA" = "1" ]; then
  st=$(docker inspect -f "{{.State.Status}}" dlna-renderer 2>/dev/null || echo "missing")
  [ "$st" = "running" ] && ok "Container dlna-renderer is running" || fail "Container dlna-renderer status=$st"
  curl -sf http://127.0.0.1:49494/description.xml >/dev/null 2>&1 \
    && ok "DLNA renderer HTTP description OK" || fail "DLNA renderer HTTP check failed"
fi

if [ "$ENABLE_EQ" = "1" ]; then
  pactl list short sinks 2>/dev/null | grep -q bedroom_eq_sink \
    && ok "PipeWire bedroom_eq_sink active" || fail "PipeWire bedroom_eq_sink missing"
fi

for js in /local/audio-pipeline-card.js /local/bluetooth-manager-card.js; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:8123$js")
  [ "$code" = "200" ] && ok "Custom card $js -> HTTP 200" || fail "Custom card $js -> HTTP $code"
done

python3 "$SCRIPT_DIR/tests/test_audio_hub.py" >/dev/null 2>&1 \
  && ok "Unit tests: test_audio_hub.py" || fail "Unit tests: test_audio_hub.py"

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
