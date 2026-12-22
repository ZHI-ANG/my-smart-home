# Module: `audio-hub` — Pro-Audio Multi-Source Hub

Turns any Linux host (Mini PC, Raspberry Pi, NUC) into a multi-source bedroom/living-room audio mixer with a live interactive Home Assistant signal-chain UI and phone-style Bluetooth manager.

## Architecture

```text
  [Music Assistant / Squeezelite] ──┐
  [AirPlay 2 (shairport-sync)]    ──┤  (Per-source -24 ~ +12 dB Gain)
  [DLNA (gmediarender/alsasink)]  ──┼──▶ PipeWire 5-Stage DSP Bus (bedroom_eq_sink)
  [Dynamic Multi-Bluetooth Inputs]──┘      35Hz HPF → Auto-Headroom → 3-Band Parametric EQ
                                                          │
                                                          ▼
                                       [1-Tap Output Switch: 3.5mm AUX Wired ⇄ Bluetooth A2DP]
```

## Step 1 — Probe Target Hardware (Agent Checklist)
Run on the target Linux host and record into `site_profile.yaml`:
1. **User UID & PipeWire**:
   ```bash
   id -u && XDG_RUNTIME_DIR=/run/user/$(id -u) pactl info | grep "Server Name"
   ```
   Confirm `PipeWire` is active.
2. **Analog / USB Output Sink & 3.5mm Ports**:
   ```bash
   XDG_RUNTIME_DIR=/run/user/$(id -u) pactl list short sinks
   XDG_RUNTIME_DIR=/run/user/$(id -u) pactl list cards | grep -E "Name:|analog-output"
   ```
3. **Bluetooth Adapter & Speaker MAC** (optional if using 3.5mm AUX or USB DAC only):
   ```bash
   bluetoothctl show | grep -E "Controller|Alias|Powered"
   bluetoothctl devices Paired
   ```
4. **Network Interface** (for Avahi/AirPlay 2 and DLNA):
   ```bash
   ip -4 route get 1.1.1.1
   ```

## Step 2 — Deploy PipeWire 5-Stage DSP Bus
1. Copy `templates/pipewire/10-stable-quantum.conf` and `templates/pipewire/60-audio-hub-eq.conf` to `~/.config/pipewire/pipewire.conf.d/`.
2. Restart user PipeWire:
   ```bash
   systemctl --user restart pipewire wireplumber
   pactl list short sinks | grep bedroom_eq_sink
   ```

## Step 3 — Deploy AirPlay 2 + DLNA Containers
1. Instantiate `templates/shairport-sync.conf.tmpl` and `templates/docker-compose.audio-hub.yml.tmpl` using `site_profile.yaml`.
2. Build & start:
   ```bash
   docker compose -f docker-compose.audio-hub.yml up -d --build
   ```

## Step 4 — Deploy `audio_hub_daemon.py` (Systemd User Service)
1. Instantiate `audio_hub_config.json` with values from `site_profile.yaml` (`analog_sink`, `primary_speaker_bt_mac`, `default_aux_mode`, etc.).
2. Install Python dependencies (`python3-dbus`, `python3-gi`) and create `~/.config/systemd/user/audio-hub.service`.
3. Generate a 3-second ultra-quiet keepalive WAV (`keepalive.wav`) if the speaker auto-sleeps on idle.
4. Enable and start `audio-hub.service`.

## Step 5 — Install Custom HA Cards & Dashboards
1. Copy `templates/www/audio-pipeline-card.js` and `templates/www/bluetooth-manager-card.js` into Home Assistant's `/config/www/`.
2. Register both in `/config/.storage/lovelace_resources` (`?v=1`) — **NOT** in `configuration.yaml`.
3. Copy `templates/dashboards/audio.yaml.tmpl` and `bluetooth.yaml.tmpl` to `/config/dashboards/`, updating entity IDs to match what HA discovered from MQTT.
4. Restart Home Assistant and run `./verify.sh` + `python3 tests/test_audio_hub.py`.

---

## Battle-Tested Pitfalls (READ BEFORE DEBUGGING)

1. **Client Volume vs. PipeWire Gain Double-Attenuation**:
   - GStreamer `pulsesink` and `squeezelite-pulseaudio` write directly to PipeWire sink-input volume, fighting HA's `-24 ~ +12 dB` channel gain or causing sudden volume jumps.
   - **Fix**: Always use ALSA backends (`--gstout-audiosink=alsasink` / standard ALSA `squeezelite`) + `libasound2-plugins` + `/etc/asound.conf` (`type pulse`). Client volume stays internal in software; PipeWire sink-input volume is 100% owned by HA.
2. **Single Bluetooth Radio Crackling (Dual A2DP Contention)**:
   - A single 2.4GHz Bluetooth chip cannot reliably sustain `SBC-XQ` (552 kbps OUT) + simultaneous A2DP Bluetooth IN (328–576 kbps) without xruns/crackling.
   - **Fix**: Either connect the primary speaker via **3.5mm AUX wired** (best: zero latency, lossless, frees 100% of Bluetooth for inputs), OR keep Bluetooth output on standard `a2dp-sink` (`sbc`) with `default.clock.min-quantum = 1024`.
3. **PipeWire Cubic Volume Scale Feels Silent Below 50%**:
   - PipeWire uses `dB = 60 * log10(hw/100)`. Applying an extra gamma curve makes 0–50% inaudible.
   - **Fix**: Use our exact perceptual linear-in-dB mapping (`-36 dB .. 0 dB` for AUX/line-out, `-36 dB .. -6 dB` for BT speakers) in `audio_hub_daemon.py`.
4. **3.5mm Hardware Jack-Sense Quirks on Linux**:
   - Some Realtek HDA codecs (e.g. ALC245 on AMD Mini PCs) always report `Headphone Jack = off` even when plugged in.
   - **Fix**: Force port switching with `pactl set-sink-port <analog_sink> analog-output-headphones` via the 1-tap AUX/BT mode switch in HA.
5. **CJK/UTF-8 Bluetooth Track Titles Escaped by `busctl`**:
   - `busctl get-property` escapes non-ASCII UTF-8 bytes as octal (`\346\204\233`).
   - **Fix**: Read `org.bluez.MediaPlayer1` via native Python `dbus.SystemBus()`.
6. **Headless `gdm` Stealing Audio/Bluetooth**:
   - On Ubuntu Desktop running headless, `gdm`'s `wireplumber` steals Bluetooth audio profiles. Always mask `/var/lib/gdm3/.config/systemd/user/wireplumber.service`.
