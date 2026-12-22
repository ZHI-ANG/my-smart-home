# my-smart-home

个人自用的模块化智能家居蓝图（面向 Coding Agent 编排），主要用于自己换房、换路由器、换主机或重装环境时，快速按需重建整套系统（路由器隔离网段 → Linux 主机底座 + Home Assistant → 音频 / 监控 / 投影 / Thread 灯光）。

> **说明**：本项目为个人自用配置蓝图，按我自己的硬件与使用习惯维护，**不面向通用分发，也不承接外部功能需求或 Issue 支持**。如果你刚好对其中某个模块（比如音频链路）感兴趣，欢迎直接 Fork 后交给自己的 Coding Agent 按你的环境魔改。

## 使用方式

```bash
git clone https://github.com/ZHI-ANG/my-smart-home.git
cd my-smart-home
```

打开 Coding Agent（Antigravity / Claude Code / Codex 等），直接说明需求即可（Agent 会先按 [`AGENTS.md`](./AGENTS.md) 和 [`catalog.yaml`](./catalog.yaml) 访谈确认模块与子功能，再自动探测环境生成本地 `site_profile.yaml` 并部署验收）：

- **整套迁移重建**：
  > 「读一下 `AGENTS.md` 和 `catalog.yaml`，我要在新网络/新主机上重建 `my-smart-home`，先问我本次需要启用哪些模块和子功能，再探测环境并部署。」
- **只恢复部分模块**（例如跳过 DLNA、跳过极米或跳过 Thread）：
  > 「读一下 `AGENTS.md` 和 `catalog.yaml`，本次只部署 `core` + `audio-hub`（不含 DLNA）+ `music-assistant`，帮我适配设备并跑通验收。」

## 模块清单（1 必选底座 + 6 个可选模块）

| 模块 | 状态 | 说明 |
| :--- | :---: | :--- |
| **`core`** | 必选 | Docker + Mosquitto MQTT v5 + Home Assistant + 中/日/英三语框架 + Tailscale 子网穿透 |
| **`router-openwrt`** | 可选 | OpenWrt 便携隔离局域网（有线 WAN / 5G 中继伪装、WAN DROP、DoH、静态 DHCP、摄像头断云） |
| **`audio-hub`** | 可选 | PipeWire 5 段实时 EQ + AirPlay 2 + 可选 DLNA + 动态多蓝牙输入 + 3.5mm AUX/蓝牙一键切换 + 信号链/蓝牙管理自定义卡片 |
| **`music-assistant`** | 可选 | Music Assistant 无损音乐中枢（ALSA Squeezelite 专属解耦通道 + 可选网易云 VIP 防 405 三车道代理） |
| **`camera-frigate`** | 可选 | Frigate NVR（RTSP/USB WebRTC）+ 滚动配额 + 可选 Google Drive 零拷贝硬链接秒传 |
| **`xgimi-remote`** | 可选 | 极米投影仪 LAN 自动发现 + 2 段 9s BLE 蓝牙唤醒 + Apple TV / 极米统一影音遥控卡片（`media-remote-card.js`） |
| **`thread-lights`** | 可选 | nRF52840 OpenThread 边界路由器 + Thread/Matter 呼吸灯底座 |

## 隐私与自检

- **本地配置隔离**：所有个人 IP、MAC、声卡名、账号密钥均保存在本地 `site_profile.yaml`（已 `.gitignore`），不入库。
- **防泄密与可复现自检**：
  - `./scripts/check_no_secrets.sh`：提交前扫描敏感信息与个人设备名；
  - `./scripts/test_reproducibility.sh`：在隔离 Docker 沙盒内验证模板渲染、镜像构建、全新 HA + Mosquitto 启动及全部单元测试。
