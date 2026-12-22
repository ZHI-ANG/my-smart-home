# Module: `thread-lights` — OpenThread Border Router (nRF52840) + Thread RGB Lights

Deploys a dedicated **OpenThread Border Router (OTBR)** using a Nordic **nRF52840 USB Dongle** (OpenThread RCP firmware) so Matter/Thread or custom ESP32-C6 MQTT-over-Thread RGB lights join a low-latency IPv6 mesh managed directly in Home Assistant.

## Architecture

```text
  [ESP32-C6 / Matter Thread Lights]
         │  IEEE 802.15.4 Thread IPv6 Mesh (Channel 15)
         ▼
  nRF52840 USB Dongle (OpenThread RCP) ──▶ OTBR Container (:8080 Web / :8081 REST)
                                               │
                                               ▼
                                  Mosquitto MQTT v5 + Home Assistant
```

## Step 1 — Probe nRF52840 USB Dongle
Plug in the nRF52840 dongle flashed with OpenThread RCP firmware and run:
```bash
ls -la /dev/serial/by-id/
```
Record the persistent `/dev/serial/by-id/usb-Nordic_Semiconductor_...` path into `site_profile.yaml`.

## Step 2 — Deploy OTBR
1. Instantiate `templates/docker-compose.otbr.yml.tmpl` with `{{RCP_SERIAL_BY_ID}}` and `{{NET_IFACE}}`.
2. Start container:
   ```bash
   docker compose -f docker-compose.otbr.yml up -d
   ```
3. Form a Thread network (either via OTBR Web UI `http://<HOST_IP>:8080` or `docker exec otbr ot-ctl dataset init new && ot-ctl dataset commit active && ot-ctl ifconfig up && ot-ctl thread start`).
4. In Home Assistant (`Settings → Devices & Services`), add the **OpenThread Border Router** integration pointing to `http://127.0.0.1:8081` and set it as the preferred Thread network.

## Battle-Tested Pitfalls
1. **nRF52840 Cannot Do Bluetooth Audio (A2DP)**:
   - nRF52840 is an 802.15.4 + BLE-only chip (no Bluetooth Classic BR/EDR baseband). Keep it dedicated exclusively to OTBR/Thread.
2. **Wi-Fi 2.4GHz Channel Coexistence**:
   - Thread Channel 15 (2425 MHz) sits cleanly between Wi-Fi 2.4GHz Channels 1 and 6, or pair Wi-Fi 2.4GHz on Channel 11 with Thread Channel 15 to avoid interference.
3. **Persistent `/dev/serial/by-id/` Mapping**:
   - Always bind `/dev/serial/by-id/...:/dev/ttyRCP` instead of `/dev/ttyACM0`, which shifts if other USB devices are plugged in.

## Verify
Run `./verify.sh` and confirm `ot-ctl state` is `leader` / `router` / `child`.
