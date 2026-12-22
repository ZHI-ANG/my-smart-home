#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== Verifying Module: xgimi-remote ==="
st=$(systemctl --user is-active xgimi-bridge.service 2>&1 || true)
[ "$st" = "active" ] && ok "xgimi-bridge.service is active" || fail "xgimi-bridge.service status=$st"

python3 "$SCRIPT_DIR/tests/test_xgimi_remote.py" >/dev/null 2>&1 \
  && ok "Unit tests: test_xgimi_remote.py" || fail "Unit tests: test_xgimi_remote.py"

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
