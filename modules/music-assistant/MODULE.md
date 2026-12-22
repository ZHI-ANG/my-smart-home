# Module: `music-assistant` — Lossless Music Server + ALSA Squeezelite (+ Optional NetEase Proxy)

Streams lossless music from Music Assistant (Spotify, Apple Music, Tidal, Local Library, NetEase Cloud Music, etc.) into `audio-hub`'s PipeWire DSP bus via a dedicated ALSA Squeezelite channel.

## Architecture

```text
  Music Assistant (:8095, EBU R128 -14 LUFS + Smart Fades)
         │  (localhost SlimProto lossless PCM/FLAC)
         ▼
  Squeezelite (ALSA internal software volume + libasound2-plugins `type pulse`)
         │
         ▼
  PipeWire `bedroom_eq_sink` (audio-hub)  ──▶  Speaker (3.5mm AUX / Bluetooth)
```

## Deployment Steps
1. Build & start `music-assistant` and `squeezelite` from `templates/docker-compose.music-assistant.yml.tmpl`.
2. In Music Assistant (`http://<HOST_IP>:8095`):
   - Enable the **SlimProto** player provider (`Bedroom Audio (MA)` auto-appears).
   - **Recommended**: Disable unused auto-discovery player providers (`airplay`, `dlna`, `chromecast`) if you don't want duplicate/TV players cluttering MA.
3. In Home Assistant (`Settings → Devices & Services → Add Integration`), add the official **Music Assistant** integration (`http://127.0.0.1:8095`) so `media_player.bedroom_audio_ma` exposes live `Artist - Title` metadata to `audio-pipeline-card.js`.
4. *(Optional, for NetEase Cloud Music VIP users)*:
   - Enable `netease-api` (`:3002`) in Compose and run `templates/ncm_proxy.py` (`:3000`) as a systemd user service.
   - Point MA's NetEase Cloud Music provider to `http://127.0.0.1:3000`.

## Battle-Tested Pitfalls
1. **Why Squeezelite instead of AirPlay 2 or DLNA for MA?**
   - AirPlay 2 is single-client preemptive (connecting an iPhone/Mac kicks MA off).
   - DLNA is slow to sync state and lacks reliable gapless playback.
   - SlimProto/Squeezelite is lossless, instant-skip, gapless, and dedicated exclusively to MA.
2. **Why ALSA `squeezelite` instead of `squeezelite-pulseaudio`?**
   - `squeezelite-pulseaudio` writes directly to PipeWire's sink-input volume, causing double-attenuation (`-34.5 dB` silence at 50% volume) and fighting HA's `-24 ~ +12 dB` channel gain.
   - Standard ALSA `squeezelite` + `libasound2-plugins` (`/etc/asound.conf` `type pulse`) keeps MA's volume internal in software and leaves PipeWire sink-input gain 100% owned by HA.
3. **NetEase Unplayable Gray Tracks Stalling MA**:
   - `ncm_proxy.py` filters `subp == 0 && pl == 0 && !cs` tracks at `/playlist/track/all` and `/album`, applies a 3-lane QoS queue (`EXPRESS` > `SEARCH` > `Metadata Semaphore(4)`), and caches unplayable `/song/url` responses for 600s.

## Verify
Run `./verify.sh` and `python3 tests/test_ncm_proxy.py`.
