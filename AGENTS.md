# AGENTS.md — my-smart-home (Agent-First Portable Smart-Home & Migration Blueprint)

> **Audience**: Coding Agents (Antigravity, Claude Code, Codex, Cursor, etc.).  
> **Goals**:
> 1. **Personal Migration / Rebuild (换房 / 换路由器 / 换小主机一键重建)** — Quickly rebuild the entire stack (OpenWrt router → Linux host → Home Assistant → selected modules) in a new home or on new hardware.
> 2. **Modular Reproducing (按需重建)** — Let anyone with zero smart-home experience pick only the modules they want (e.g. `audio-hub` only, or `camera-frigate` only) and deploy with automated verification.

---

## 0. Golden Rules for Agents

1. **Never assume the user's hardware matches the author's.** Always probe the target host first and generate a local `site_profile.yaml` (gitignored).
2. **Never hardcode personal secrets or device IDs into repo templates.** All MACs, IPs, tokens, sound card names, and entity prefixes come from `site_profile.yaml`.
3. **Deploy only what the user selected** (plus required dependencies declared in `catalog.yaml`).
4. **Never claim a module is done until its `verify.sh` and unit tests exit `0` (`FAIL=0`).**
5. **Read each module's `Pitfalls` section BEFORE touching configs.** Every pitfall documented in `MODULE.md` was discovered the hard way on real hardware.

---

## 1. Mandatory 4-Step Interactive Workflow

### Step 1 — Mandatory Requirement Interview (Ask BEFORE Touching Anything)
**NEVER blindly deploy all modules or all sub-features.** Always read [`catalog.yaml`](./catalog.yaml) and interview the user first in plain language:
1. **Scenario**: Is this a **new-home / hardware migration** (restoring from backup + adapting to new router/host) or a **fresh selective install**?
2. **Module Selection**: Present every module in `catalog.yaml` and ask which ones to **enable** vs **skip** (for example: skip `router-openwrt`, skip `xgimi-remote`, skip `thread-lights`, or skip `camera-frigate`).
3. **Sub-Feature Selection**: For each enabled module, confirm its `optional_features` from `catalog.yaml` so unwanted components are never installed:
   - `audio-hub`: AirPlay 2? **DLNA?** Bluetooth inputs? 3.5mm AUX wired mode? 5-stage EQ?
   - `music-assistant`: Local Squeezelite? **NetEase Cloud Music proxy?**
   - `camera-frigate`: RTSP cameras? USB webcam? **Google Drive backup?** Away-mode automation?
   - `router-openwrt`: Wired WAN vs 5GHz wireless repeater? DoH encrypted DNS? Camera WAN block?
4. **Target Host & Language**: Local or SSH host (`ssh <alias>`), and preferred UI language (`中文` / `日本語` / `English`).

Write the exact `enabled: true/false` decisions into `./site_profile.yaml` (`selected_modules` and per-module `features`) and **confirm the plan with the user before deploying**.

> **Strict Rule**: Only deploy containers, systemd services, HA dashboards, and `verify.sh` checks for modules & sub-features marked `true` in `site_profile.yaml`. If the user disables `dlna`, omit the `dlna-renderer` service from Compose, omit the DLNA channel from the UI card, and run `ENABLE_DLNA=0 ./modules/audio-hub/verify.sh`.

### Step 2 — Automated Hardware & Environment Probe
Once the user selects modules, run non-destructive probe commands on the target host to fill `site_profile.yaml`:
- OS & Docker: `uname -a`, `docker --version`, `id -u` (UID for `/run/user/<uid>`)
- Network interface & LAN IP: `ip -4 route get 1.1.1.1`
- Audio & Bluetooth (if `audio-hub` selected):
  - `pactl list short sinks` (find analog/USB/HDMI output sink name)
  - `pactl list cards` (check 3.5mm jack ports & Bluetooth card)
  - `bluetoothctl show` & `bluetoothctl devices Paired` (find speaker MAC if wireless)
- Save findings into `./site_profile.yaml` (never commit this file).

### Step 3 — Module-by-Module Deployment
1. Always deploy [`core/`](./core/PLAYBOOK.md) first (Docker + Mosquitto MQTT v5 + Home Assistant).
2. Deploy each selected module under `modules/<name>/` following its `MODULE.md` playbook:
   - Instantiate templates from `modules/<name>/templates/` using values from `site_profile.yaml`;
   - Register custom Lovelace JS cards in `/config/.storage/lovelace_resources` (NOT `configuration.yaml` when HA runs in storage mode);
   - Restart affected services and wait for HTTP 200.

### Step 4 — Automated Verification & Handoff
1. Run `core/verify.sh` and each installed module's `verify.sh` + unit tests (`tests/*.py`).
2. Fix any failure before finishing.
3. Give the user a concise summary:
   - Dashboard URLs (HA, Music Assistant, etc.);
   - How to pull-to-refresh the HA mobile app;
   - How to run `verify.sh` later if they want a health check.

---

## 2. Repository Map

- `catalog.yaml` — Machine-readable module catalog (dependencies, hardware requirements, ports).
- `core/` — Required base stack (Mosquitto MQTT v5 + Home Assistant + shared language selector + Tailscale remote access).
- `modules/router-openwrt/` — Portable isolated smart-home LAN router (OpenWrt 25.12+, WAN DROP, 5GHz repeater/wired WAN, DoH, DHCP leases, IoT WAN block).
- `modules/audio-hub/` — Pro-grade PipeWire 5-stage DSP mixer, AirPlay 2, DLNA, dynamic multi-Bluetooth inputs, AUX/BT 1-tap switching, and custom HA UI cards (`audio-pipeline-card.js` & `bluetooth-manager-card.js`).
- `modules/music-assistant/` — Music Assistant + lossless ALSA Squeezelite + optional NetEase Cloud Music anti-405 QoS proxy (`ncm_proxy.py`).
- `modules/camera-frigate/` — Frigate NVR (RTSP/USB + go2rtc WebRTC) + rolling disk quota + zero-copy local-TZ hardlink mirror for optional rclone cloud backup.
- `modules/xgimi-remote/` — XGIMI projector LAN auto-discovery (UDP 16735 + TCP 13145 Settings) + 2-phase 9s BLE wake + anti-mistap D-pad dashboard.
- `modules/thread-lights/` — nRF52840 OpenThread Border Router (OTBR) + Thread/Matter lighting base.
- `scripts/check_no_secrets.sh` — Pre-publish sanitizer check to ensure zero personal MACs, IPs, or tokens leak into git.
