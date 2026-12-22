# Module: `router-openwrt` — Isolated Smart-Home LAN Router (OpenWrt)

Creates a portable, self-contained private LAN (`192.168.10.0/24` or any chosen subnet) behind an OpenWrt router (running OpenWrt 24.10/25.12+).  
**Biggest migration superpower**: Whenever you move to a new apartment, hotel, or home, you only update the router's **upstream WAN** (Ethernet or 5GHz Wi-Fi repeater) — every smart-home device, static IP, camera, and Home Assistant config inside your private LAN keeps working **with zero reconfiguration**!

## Supported Upstream Modes
1. **5GHz Wireless Repeater + MAC Spoofing** (rental / shared Wi-Fi):
   - Connects `radio1` (5GHz) as `wwan` client with a randomized MAC (hides router vendor OUI);
   - Converts the 2.5G `eth0` port into a LAN port (`br-lan`) so your Mini PC gets a 2.5G wired link.
2. **Wired Ethernet WAN** (dedicated home broadband / fiber modem):
   - Uses `eth0` as standard DHCP/PPPoE `wan` interface; `eth1` + Wi-Fi serve `br-lan`.

## Step 1 — Initial Router Access & SSH Key Hardening
1. Flash official OpenWrt (e.g. `mediatek/filogic` sysupgrade via U-Boot or LuCI).
2. Generate a dedicated Ed25519 SSH key on your laptop (`ssh-keygen -t ed25519 -f ~/.ssh/router_key`) and import the public key via LuCI (`System → Administration → SSH-Keys`).
3. Harden management plane (LAN-only, key-only):
   - `dropbear`: `PasswordAuth='off'`, `RootPasswordAuth='off'`, `Interface='lan'`
   - `uhttpd`: bind HTTP/HTTPS strictly to `{{ROUTER_LAN_IP}}:80` and `{{ROUTER_LAN_IP}}:443`

## Step 2 — Firewall, Encrypted DNS (DoH) & Wi-Fi Separation
Instantiate and run `templates/apply_openwrt_hardening.sh.tmpl` via SSH on the router:
- **Firewall**: `wan` zone `input='DROP'`, `forward='DROP'`, `masq='1'`, `mtu_fix='1'`, `syn_flood='1'`, `flow_offloading='1'`, `flow_offloading_hw='1'`.
- **Encrypted DNS (DoH)**: Install `https-dns-proxy` + `luci-app-https-dns-proxy` (`apk add` on OpenWrt 25.12+ or `opkg install` on older OpenWrt):
  - Upstream Cloudflare + Google DoH (`127.0.0.1:5053` / `5054`), `force_dns='1'`, `dnsmasq.noresolv='1'`.
  - Set `canary_domains_icloud='0'` so Apple iCloud Private Relay works normally.
- **Dual-Band Wi-Fi**:
  - `5GHz`: WPA2/WPA3 Mixed (`sae-mixed`), `HE80` for phones/laptops.
  - `2.4GHz`: WPA2 (`psk2`), `HE20` dedicated to 2.4GHz IoT devices (cameras, plugs); avoid Channel 6 if running Thread Channel 15 (use Channel 11).
  - **Never enable hidden SSID (`hidden='1'`)** — breaks IoT reconnects and cold-boot drivers.
- **DHCP Static Leases**: Bind your Mini PC (e.g. `.165`) and RTSP cameras (e.g. `.187`).
- **Optional IoT Camera WAN Block**: Add a `firewall` rule (`target='REJECT'`) by camera MAC to keep local-only RTSP cameras off the internet (toggleable with 1 `uci set` command).

## Step 3 — Remote Access via Tailscale (On Mini PC)
Instead of opening any port on the router WAN, run Tailscale on the Linux Mini PC with subnet routing:
```bash
sudo tailscale up --advertise-routes={{LAN_SUBNET_CIDR}}
```
Approve the subnet route in the Tailscale admin console (and disable key expiry for the Mini PC). You can then reach Home Assistant, Frigate, Music Assistant, and OpenWrt LuCI (`{{ROUTER_LAN_IP}}`) from anywhere in the world.

## Verify
Run `./verify.sh <router_ssh_host>` and confirm `FAIL=0`.
