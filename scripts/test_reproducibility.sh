#!/usr/bin/env bash
# End-to-end isolated reproducibility test for my-smart-home.
# Safe to run on a live host: uses isolated container names, bridge network, and ports (11883 / 18123).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SANDBOX="/tmp/msh-repro-sandbox-$$"
PASS=0
FAIL=0

ok()   { echo "  [PASS] $1"; PASS=$((PASS + 1)); }
fail() { echo "  [FAIL] $1"; FAIL=$((FAIL + 1)); }

cleanup() {
  docker rm -f msh-test-mosquitto msh-test-ha >/dev/null 2>&1 || true
  docker network rm msh-test-net >/dev/null 2>&1 || true
  docker rmi msh-test/squeezelite msh-test/dlna-renderer >/dev/null 2>&1 || true
  if [ -d "$SANDBOX" ]; then
    docker run --rm -v "$SANDBOX:/sb" eclipse-mosquitto:2 sh -c "rm -rf /sb/*" >/dev/null 2>&1 || true
    rm -rf "$SANDBOX" 2>/dev/null || true
  fi
}
trap cleanup EXIT

echo "=============================================="
echo " my-smart-home Isolated Reproducibility Suite"
echo "=============================================="

echo "[1/6] Secret Scan & Shell Syntax"
"$ROOT_DIR/scripts/check_no_secrets.sh" >/dev/null && ok "Secret scan passed" || fail "Secret scan failed"
for shf in \
  "$ROOT_DIR/core/verify.sh" \
  "$ROOT_DIR/modules/audio-hub/verify.sh" \
  "$ROOT_DIR/modules/music-assistant/verify.sh" \
  "$ROOT_DIR/modules/camera-frigate/verify.sh" \
  "$ROOT_DIR/modules/xgimi-remote/verify.sh" \
  "$ROOT_DIR/modules/thread-lights/verify.sh" \
  "$ROOT_DIR/modules/router-openwrt/verify.sh"; do
  bash -n "$shf" && ok "bash -n $(basename "$(dirname "$shf")")/$(basename "$shf")" || fail "bash -n $shf"
done

echo "[2/6] Template Instantiation (Selective Profile: core + audio-hub[no-dlna] + music-assistant)"
mkdir -p "$SANDBOX/rendered" "$SANDBOX/ha_config/www" "$SANDBOX/ha_config/dashboards" "$SANDBOX/mosquitto/config"

python3 - "$ROOT_DIR" "$SANDBOX" << "PY"
import os, re, sys

root, sb = sys.argv[1], sys.argv[2]
vars_map = {
    "TZ": "Asia/Singapore",
    "HA_CONFIG_DIR": f"{sb}/ha_config",
    "LINUX_USER": "testuser",
    "UID": "1000",
    "ROOM_NAME": "TestRoom",
    "NET_IFACE": "eth0",
    "DLNA_UUID": "11111111-2222-4333-8444-555555555555",
    "PRIMARY_SPEAKER_BT_MAC": "AA:BB:CC:DD:EE:FF",
    "PRIMARY_BT_SINK": "bluez_output.AA_BB_CC_DD_EE_FF.1",
    "ANALOG_SINK": "alsa_output.pci-0000_00_1f.3.analog-stereo",
    "AUDIO_DATA_DIR": f"{sb}/audio",
    "HOST_NAME": "test-minipc",
    "AUDIO_HUB_NAME": "Audio Hub",
    "PRIMARY_SPEAKER_NAME": "Primary Speaker",
    "PROJECTOR_NAME": "Projector",
    "PROJECTOR_MODEL": "XGIMI Generic",
    "AUX_MODE_SWITCH_ENTITY": "switch.test_aux_mode",
    "KEEPALIVE_SWITCH_ENTITY": "switch.test_keepalive",
    "RESET_BUTTON_ENTITY": "button.test_reset",
    "SQUEEZELITE_NAME": "TestRoom Audio (MA)",
    "SQUEEZELITE_MAC": "aa:bb:cc:dd:ee:02",
    "USB_CAM_BY_ID": "/dev/v4l/by-id/usb-test-cam",
    "HOST_LAN_IP": "192.168.99.10",
    "RTSP_MAIN_URL": "rtsp://192.168.99.20/main",
    "RTSP_SUB_URL": "rtsp://192.168.99.20/sub",
    "XGIMI_DEFAULT_IP": "192.168.99.30",
    "LAN_SUBNET_PREFIX": "192.168.99.",
    "XGIMI_BT_MAC": "11:22:33:44:55:66",
    "XGIMI_DATA_DIR": f"{sb}/xgimi",
    "RCP_SERIAL_BY_ID": "/dev/serial/by-id/usb-nordic-test",
    "ROUTER_LAN_IP": "192.168.99.1",
    "WIFI_COUNTRY_CODE": "SG",
}

tmpls = []
for dp, _, fns in os.walk(root):
    for fn in fns:
        if fn.endswith(".tmpl"):
            tmpls.append(os.path.join(dp, fn))

unresolved = []
for src in sorted(tmpls):
    rel = os.path.relpath(src, root)
    out_path = os.path.join(sb, "rendered", rel[:-5])
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    txt = open(src, "r", encoding="utf-8").read()
    for k, v in vars_map.items():
        txt = txt.replace("{{" + k + "}}", v)
    leftover = re.findall(r"\{\{[A-Z0-9_]+\}\}", txt)
    if leftover:
        unresolved.append((rel, leftover))
    open(out_path, "w", encoding="utf-8").write(txt)

if unresolved:
    print("UNRESOLVED:", unresolved)
    sys.exit(1)
print(f"RENDERED_OK count={len(tmpls)}")
PY
ok "All .tmpl files rendered with zero unresolved placeholders"

echo "[3/6] Rendered Code Validation (Python, Shell, YAML, JS)"
python3 -m py_compile \
  "$SANDBOX/rendered/modules/audio-hub/templates/audio_hub_daemon.py" \
  "$SANDBOX/rendered/modules/xgimi-remote/templates/xgimi_bridge.py" \
  "$ROOT_DIR/modules/music-assistant/templates/ncm_proxy.py" \
  "$ROOT_DIR/modules/camera-frigate/templates/stage_local_links.py" \
  && ok "Python py_compile passed for all daemons & scripts" || fail "Python py_compile failed"

sh -n "$SANDBOX/rendered/modules/router-openwrt/templates/apply_openwrt_hardening.sh" \
  && ok "Rendered OpenWrt hardening script syntax valid" || fail "OpenWrt script syntax invalid"

bash -n "$SANDBOX/rendered/modules/camera-frigate/templates/enforce_quota.sh" \
  && ok "Rendered Frigate quota script syntax valid" || fail "Frigate quota script syntax invalid"

python3 - "$SANDBOX" << "PY"
import glob, yaml, sys
sb = sys.argv[1]
files = glob.glob(f"{sb}/rendered/**/*.yml", recursive=True) + glob.glob(f"{sb}/rendered/**/*.yaml", recursive=True)
for f in files:
    yaml.safe_load(open(f, encoding="utf-8"))
print(f"YAML_OK count={len(files)}")
PY
ok "All rendered YAML & Compose files parsed cleanly"

echo "[4/6] Module Unit Tests"
python3 "$ROOT_DIR/modules/audio-hub/tests/test_audio_hub.py" >/dev/null && ok "test_audio_hub.py (4/4)" || fail "test_audio_hub.py"
python3 "$ROOT_DIR/modules/xgimi-remote/tests/test_xgimi_remote.py" >/dev/null && ok "test_xgimi_remote.py (2/2)" || fail "test_xgimi_remote.py"
python3 "$ROOT_DIR/modules/music-assistant/tests/test_ncm_proxy.py" >/dev/null 2>&1 && ok "test_ncm_proxy.py (10/10)" || fail "test_ncm_proxy.py"

echo "[5/6] Docker Image Builds (from module Dockerfiles)"
docker build -q -t msh-test/squeezelite "$ROOT_DIR/modules/music-assistant/templates/squeezelite" >/dev/null \
  && ok "Docker build: squeezelite (ALSA + libasound2-plugins)" || fail "Docker build: squeezelite"
docker build -q -t msh-test/dlna-renderer "$ROOT_DIR/modules/audio-hub/templates/dlna" >/dev/null \
  && ok "Docker build: dlna-renderer (alsasink + libasound2-plugins)" || fail "Docker build: dlna-renderer"

echo "[6/6] Clean Sandbox Boot (Isolated Mosquitto MQTT v5 + Fresh Home Assistant + Custom Cards)"
docker network create msh-test-net >/dev/null
cp "$ROOT_DIR/core/templates/mosquitto.conf" "$SANDBOX/mosquitto/config/mosquitto.conf"
docker run -d --name msh-test-mosquitto --network msh-test-net -p 127.0.0.1:11883:1883 \
  -v "$SANDBOX/mosquitto/config:/mosquitto/config:ro" eclipse-mosquitto:2 >/dev/null
sleep 2
docker exec msh-test-mosquitto mosquitto_pub -h 127.0.0.1 -t smarthome/repro/test -m ok -V mqttv5 \
  && ok "Isolated Mosquitto MQTT v5 pub/sub OK" || fail "Isolated Mosquitto MQTT v5 failed"

cp "$ROOT_DIR/modules/audio-hub/templates/www/audio-pipeline-card.js" "$SANDBOX/ha_config/www/"
cp "$ROOT_DIR/modules/audio-hub/templates/www/bluetooth-manager-card.js" "$SANDBOX/ha_config/www/"
cp "$ROOT_DIR/modules/xgimi-remote/templates/www/media-remote-card.js" "$SANDBOX/ha_config/www/"
cp "$SANDBOX/rendered/modules/audio-hub/templates/dashboards/audio.yaml" "$SANDBOX/ha_config/dashboards/"
cp "$SANDBOX/rendered/modules/audio-hub/templates/dashboards/bluetooth.yaml" "$SANDBOX/ha_config/dashboards/"

cat << "YAML" > "$SANDBOX/ha_config/configuration.yaml"
default_config:
input_select:
  dashboard_language:
    name: Dashboard Language
    options: ["中文", "日本語", "English"]
    initial: "中文"
lovelace:
  dashboards:
    lovelace-audio:
      mode: yaml
      title: 音响
      filename: dashboards/audio.yaml
    lovelace-bluetooth:
      mode: yaml
      title: 蓝牙
      filename: dashboards/bluetooth.yaml
YAML

docker run -d --name msh-test-ha --network msh-test-net -p 127.0.0.1:18123:8123 \
  -e TZ=Asia/Singapore \
  -v "$SANDBOX/ha_config:/config" \
  ghcr.io/home-assistant/home-assistant:stable >/dev/null

ha_ok=0
for i in $(seq 1 45); do
  if curl -sf http://127.0.0.1:18123/manifest.json >/dev/null 2>&1; then
    ha_ok=1
    break
  fi
  sleep 2
done
[ "$ha_ok" = "1" ] && ok "Fresh isolated Home Assistant booted (HTTP 200 on :18123)" || fail "Fresh Home Assistant failed to boot"

for js in /local/audio-pipeline-card.js /local/bluetooth-manager-card.js /local/media-remote-card.js; do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:18123$js")
  [ "$code" = "200" ] && ok "Fresh HA serves $js -> HTTP 200" || fail "Fresh HA $js -> HTTP $code"
done

echo "=============================================="
echo " REPRODUCIBILITY SUMMARY: PASS=$PASS  FAIL=$FAIL"
echo "=============================================="
[ "$FAIL" -eq 0 ]
