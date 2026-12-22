# Module: `xgimi-remote` — XGIMI Projector LAN + BLE Wake Remote

Controls XGIMI projectors (Z-series / H-series / RS-series) directly from Home Assistant with **BLE Bluetooth Wake-on-Power**, **UDP 16735** navigation keys, **TCP 13145** native Settings menu, and **automatic LAN IP discovery** (resilient to randomized Wi-Fi MACs).

## Architecture

```text
  Home Assistant Remote Dashboard (Anti-Mistap D-Pad)
         │  MQTT (smarthome/xgimi/key/<key>)
         ▼
  xgimi_bridge.py (systemd user service)
    ├── Online  ──▶ UDP 16735 (D-pad / Home / Back / Vol / Power Off)
    ├── Settings──▶ TCP 13145 (\xff\xff\xe0\x4a + len + action:50036 JSON)
    ├── Offline ──▶ BlueZ LEAdvertisingManager1 (2-phase 9s BLE Wake: 5s peripheral + 4s broadcast)
    └── IP Lost ──▶ Parallel TCP 13145 subnet scan (auto-persists to .last_ip)
```

## Step 1 — Gather Projector Details
1. Find the projector's **Bluetooth MAC** (from `bluetoothctl scan on` or projector Settings → About → Bluetooth MAC).
2. Find the LAN subnet prefix (e.g. `192.168.1.`) and host LAN IP.
3. *(Optional)* If your XGIMI model requires a specific BLE wake token, save the 16-byte hex string to `ble_token.txt` (otherwise `xgimi_bridge.py` automatically derives `\x00 + reversed(BT_MAC) + ffffff3243524b544d`, which works on most Z-series / H-series models).

## Step 2 — Deploy `xgimi_bridge.py`
1. Instantiate `templates/xgimi_bridge.py.tmpl` with `site_profile.yaml` values.
2. Create and enable `~/.config/systemd/user/xgimi-bridge.service`.
3. Copy `templates/www/media-remote-card.js` to `/config/www/media-remote-card.js` and register `/local/media-remote-card.js?v=1` in `/config/.storage/lovelace_resources`.
4. Copy `templates/dashboards/xgimi.yaml.tmpl` to `/config/dashboards/xgimi.yaml` and register it in `configuration.yaml`.
5. *(Optional)* Add Home Assistant's built-in **Apple TV** integration so `media-remote-card.js` provides a unified **Apple TV + XGIMI** 1-screen remote (mode switcher, unified projector volume bar, Apple TV quick-launch apps in Apple TV mode, and 3-button projector quick bar: Autofocus / Settings / Menu).

## Battle-Tested Pitfalls
1. **Randomized Wi-Fi MAC Changes IP After Reboot**:
   - Modern XGIMI Android builds randomize Wi-Fi MACs, breaking static DHCP reservations. `xgimi_bridge.py` probes TCP `13145` across the LAN subnet in `<0.6s` and persists the discovered IP automatically.
2. **Native Settings Button Not Available Over UDP 16735**:
   - UDP `KEYPRESSES:139` opens app menus, not projector Settings. Native Settings requires TCP `13145` framed with `\xff\xff\xe0\x4a` + 4-byte big-endian length + `{"action":50036,"commonCmd":{"action":"3","code":"12","type":"inst"}}`.
3. **BLE Wake Reliability Under Busy Bluetooth Radios**:
   - If the Linux host's Bluetooth radio is simultaneously streaming A2DP audio or running HA BLE scanning, a short 4-second `peripheral` burst can miss the projector's low-power scan window. Our 2-phase 9-second broadcast (`5s peripheral` + `4s non-connectable broadcast`) solves this.

## Verify
Run `./verify.sh` and `python3 tests/test_xgimi_remote.py`.
