# Module: `camera-frigate` — Frigate NVR + Local Quota + Optional Cloud Backup

Turns any Linux host into a low-latency local NVR supporting RTSP IP cameras and USB webcams, with WebRTC live streaming in Home Assistant, automatic local disk quota enforcement, and optional instant Google Drive backup via `rclone`.

## Architecture

```text
  [RTSP IP Camera(s)] ──┐
  [USB Webcam(s)]     ──┼──▶ Frigate NVR (:5000, go2rtc WebRTC, 512MB shm, 128MB tmpfs)
                        │       ├──▶ Home Assistant (Live Cards + Away-Mode Auto-Arm)
                        │       ├──▶ Local Rolling Quota (e.g. 32GB cap via cron)
                        │       └──▶ Optional rclone Cloud Backup (Zero-Copy Hardlink Local-TZ Mirror)
```

## Step 1 — Probe Target Hardware (Agent Checklist)
1. **USB Cameras** (optional):
   ```bash
   ls -la /dev/v4l/by-id/
   ```
   Always map `/dev/v4l/by-id/...` (persistent across reboots) instead of `/dev/video0`.
2. **RTSP Cameras** (optional):
   Ask the user for each camera's LAN IP, RTSP URL (main + sub stream), and verify reachability with `ffprobe` or `nc -zv <cam_ip> 554`.
3. **Storage & Timezone**:
   Confirm available disk space (`df -h`), desired local recording cap (default `32GB`), and local UTC offset (e.g. `+8`).

## Step 2 — Deploy Frigate
1. Instantiate `templates/docker-compose.frigate.yml.tmpl` and `templates/config.yml.tmpl` into `~/smarthome/camera/frigate/`.
2. Start container:
   ```bash
   docker compose -f docker-compose.frigate.yml up -d
   ```
3. In Home Assistant, add the **Frigate** (or **Generic Camera** / **WebRTC**) integration and create your Cameras dashboard.

## Step 3 — Rolling Quota & Optional Cloud Backup
1. Copy `templates/enforce_quota.sh.tmpl` and `templates/stage_local_links.py` to `~/smarthome/camera/frigate/`.
2. Add an hourly cron job for `enforce_quota.sh` so recordings never fill the host SSD.
3. *(Optional Google Drive backup)*: Run `rclone config` with a personal OAuth `client_id` to avoid shared rate limits, then trigger `rclone copy` from Frigate MQTT events (`frigate/events`) with `flock` singleton locking.

## Battle-Tested Pitfalls
1. **Shared Memory (`shm_size`) & Cache (`tmpfs`)**:
   - Without `shm_size: "512mb"` and `tmpfs: /tmp/cache (128MB)`, Frigate suffers ffmpeg crashes and heavy SSD write wear.
2. **Hardlink Mirror Must Be Pruned After Quota Deletion**:
   - If you create a local-timezone hardlink mirror (`.local_mirror`) for cloud uploads, deleting old `.mp4` files from `recordings/` does **NOT** free disk space until stale hardlinks in `.local_mirror/` are also pruned! `enforce_quota.sh` handles both automatically.
3. **USB Device Path Changes Across Reboots**:
   - Never bind `/dev/video0` directly on the host side; always bind `/dev/v4l/by-id/<persistent-id>:/dev/video0`.
4. **Camera Privacy / Away-Mode Sync**:
   - When combining HA `input_boolean.away_camera_mode` with Frigate's MQTT camera toggle, add an HA startup automation to re-sync the state after container restarts.

## Verify
Run `./verify.sh` and confirm `FAIL=0`.
