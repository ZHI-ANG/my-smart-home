#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== Verifying Module: music-assistant ==="
for c in music-assistant squeezelite; do
  st=$(docker inspect -f "{{.State.Status}}" "$c" 2>/dev/null || echo "missing")
  [ "$st" = "running" ] && ok "Container $c is running" || fail "Container $c status=$st"
done

curl -sf http://127.0.0.1:8095/ >/dev/null 2>&1 \
  && ok "Music Assistant HTTP 200" || fail "Music Assistant HTTP check failed"

if [ -f "$SCRIPT_DIR/tests/test_ncm_proxy.py" ]; then
  python3 "$SCRIPT_DIR/tests/test_ncm_proxy.py" >/dev/null 2>&1 \
    && ok "Unit tests: test_ncm_proxy.py" || fail "Unit tests: test_ncm_proxy.py"
fi

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
