# Core Module Playbook (`core/`)

Required foundation for all modules: **Mosquitto MQTT v5** + **Home Assistant** + **Host Reliability Guards**.

## 1. Host Hardening (Linux Server / Mini PC)
1. Disable sleep/suspend so audio & dashboards stay online 24/7:
   ```bash
   sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
   ```
2. Enable systemd user lingering so user daemons (`PipeWire`, `audio-hub`) start at boot without GUI login:
   ```bash
   sudo loginctl enable-linger "$USER"
   ```
3. If the host runs Ubuntu Desktop (`gdm`), mask `gdm`'s `wireplumber` so it never steals Bluetooth/audio devices from the main user's PipeWire session:
   ```bash
   sudo mkdir -p /var/lib/gdm3/.config/systemd/user
   sudo ln -sf /dev/null /var/lib/gdm3/.config/systemd/user/wireplumber.service
   ```

## 2. Deploy Mosquitto MQTT v5 + Home Assistant
1. Copy `templates/mosquitto.conf` and `templates/docker-compose.yml` to your deployment directory.
2. Replace `{{TZ}}` (e.g. `Asia/Shanghai`, `Asia/Singapore`, `UTC`) and `{{HA_CONFIG_DIR}}`.
3. Start services:
   ```bash
   docker compose up -d
   ```
4. In Home Assistant UI (`http://<HOST_IP>:8123`), add the **MQTT** integration pointing to `127.0.0.1:1883` with **Protocol = 5**.
5. Add the shared `input_select.dashboard_language` helper to `configuration.yaml`:
   ```yaml
   input_select:
     dashboard_language:
       name: Dashboard Language
       options:
         - 中文
         - 日本語
         - English
       initial: 中文
   ```

## 3. Critical Pitfalls
- **Lovelace Custom JS Resources**: When Home Assistant runs in default storage mode (even with YAML dashboards), **NEVER** put `lovelace: resources:` in `configuration.yaml` (it causes a configuration error). Register custom cards in `/config/.storage/lovelace_resources` and bump `?v=N` on edits.
- **Mosquitto `ulimit -n`**: Set `nofile: 65536` in Compose so MQTT never drops connections under high entity counts.

## 4. Verify
Run `./core/verify.sh` and confirm `FAIL=0`.
