#!/usr/bin/env bash
set -u

PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== Verifying Module: camera-frigate ==="
st=$(docker inspect -f "{{.State.Status}}" frigate 2>/dev/null || echo "missing")
[ "$st" = "running" ] && ok "Container frigate is running" || fail "Container frigate status=$st"

curl -sf http://127.0.0.1:5000/api/version >/dev/null 2>&1 \
  && ok "Frigate HTTP API 200" || fail "Frigate HTTP API check failed"

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
