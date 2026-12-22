#!/usr/bin/env bash
set -u

PASS=0
FAIL=0
ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

echo "=== Verifying Core SmartHome Base ==="
for c in mosquitto homeassistant; do
  st=$(docker inspect -f "{{.State.Status}}" "$c" 2>/dev/null || echo "missing")
  [ "$st" = "running" ] && ok "Container $c is running" || fail "Container $c status=$st"
done

curl -sf http://127.0.0.1:8123/manifest.json >/dev/null 2>&1 \
  && ok "Home Assistant HTTP 200" || fail "Home Assistant HTTP check failed"

docker exec mosquitto mosquitto_pub -h 127.0.0.1 -t smarthome/test/core -m ok >/dev/null 2>&1 \
  && ok "Mosquitto MQTT publish OK" || fail "Mosquitto MQTT publish failed"

echo "SUMMARY: PASS=$PASS FAIL=$FAIL"
[ "$FAIL" -eq 0 ]
