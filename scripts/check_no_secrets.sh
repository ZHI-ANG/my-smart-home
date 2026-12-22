#!/usr/bin/env bash
# Pre-publish secret & personal-identifier leak scanner.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FAIL=0

check_absent() {
  local label="$1"
  local pattern="$2"
  if grep -rnE --exclude-dir=.git --exclude="check_no_secrets.sh" "$pattern" "$ROOT_DIR"; then
    echo "[FAIL] Found forbidden pattern ($label)!"
    FAIL=1
  else
    echo "[PASS] Clean: $label"
  fi
}

echo "=== Scanning $ROOT_DIR for leaked secrets / personal IDs ==="
check_absent "Personal LAN subnet (192.168.8.x)" "192\.168\.8\.[0-9]+"
check_absent "Personal Tailscale IP" "100\.110\.173\.29"
check_absent "Personal Bluetooth MACs" "(40:C1:F6:69:11:97|84:88:32:FF:C9:C6|C0:16:93:DF:11:66|EC:B5:0A:6A:39:ED)"
check_absent "Personal BLE wake token" "00c6c9ff328884ffffff3243524b544d"
check_absent "Personal username / hostnames" "(zhiang|mt3000|elitemini|wo_shi|jackman)"
check_absent "Personal hardware models" "(jbl_xtreme|JBL Xtreme 3|Z9X 4K|Beryl AX)"
check_absent "Hardcoded tokens/passwords" "(BEGIN PRIVATE KEY|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,})"

if [ "$FAIL" -ne 0 ]; then
  echo "SECRET SCAN FAILED!"
  exit 1
fi
echo "ALL SECRET CHECKS PASSED!"
