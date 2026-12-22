#!/usr/bin/env bash
set -u

PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== Verifying Module: thread-lights ==="
st=$(docker inspect -f "{{.State.Status}}" otbr 2>/dev/null || echo "missing")
[ "$st" = "running" ] && ok "Container otbr is running" || fail "Container otbr status=$st"

ot_st=$(docker exec otbr ot-ctl state 2>/dev/null | head -n 1 | tr -d "\r\n")
if [[ "$ot_st" =~ ^(leader|router|child)$ ]]; then
  ok "OTBR Thread state=$ot_st"
else
  fail "OTBR Thread state=$ot_st"
fi

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
