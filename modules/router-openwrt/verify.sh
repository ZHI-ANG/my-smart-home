#!/usr/bin/env bash
set -u

ROUTER_SSH="${1:-${ROUTER_SSH_ALIAS:-smart_router}}"
PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== Verifying Module: router-openwrt ($ROUTER_SSH) ==="
ssh -o ConnectTimeout=5 "$ROUTER_SSH" "echo ok" >/dev/null 2>&1 \
  && ok "SSH key login to $ROUTER_SSH" || fail "SSH login to $ROUTER_SSH failed"

wan_in=$(ssh "$ROUTER_SSH" "uci -q get firewall.@zone[1].input" 2>/dev/null || echo "")
[ "$wan_in" = "DROP" ] && ok "WAN zone input=DROP" || fail "WAN zone input=$wan_in (expected DROP)"

pw_auth=$(ssh "$ROUTER_SSH" "uci -q get dropbear.@dropbear[0].PasswordAuth" 2>/dev/null || echo "")
[ "$pw_auth" = "off" ] && ok "Dropbear PasswordAuth=off" || fail "Dropbear PasswordAuth=$pw_auth"

ssh "$ROUTER_SSH" "ps | grep -v grep | grep -q https-dns-proxy" >/dev/null 2>&1 \
  && ok "https-dns-proxy (DoH) running" || fail "https-dns-proxy not running"

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
