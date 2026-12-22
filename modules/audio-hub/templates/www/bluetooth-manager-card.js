class BluetoothManagerCard extends HTMLElement {
  constructor() {
    super();
    this._confirmSlug = null;
    this._busySlug = null;
  }

  setConfig(config) {
    this._config = config || {};
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
  }

  getCardSize() {
    return 5;
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _s(id, fallback = "") {
    return this._hass?.states?.[id]?.state ?? fallback;
  }

  _toggle(entityId) {
    if (!this._hass || !entityId) return;
    this._hass.callService("switch", "toggle", { entity_id: entityId });
  }

  _mqttPub(topic, payload = "PRESS") {
    if (!this._hass) return;
    this._hass.callService("mqtt", "publish", { topic, payload: String(payload) });
  }

  _render() {
    if (!this._hass || !this.shadowRoot) return;
    const lang = this._s("input_select.dashboard_language", "中文");
    const T = {
      "中文": {
        title: "迷你主机蓝牙",
        pairBtn: "允许配对 (2分钟)",
        pairingOn: "配对已开启",
        pairedTitle: "已配对设备",
        connected: "已连接",
        disconnected: "未连接",
        connect: "连接",
        disconnect: "断开",
        remove: "移除",
        confirmRm: "确认移除",
        cancel: "取消",
        empty: "暂无其他已配对设备",
        footer: "广播名 Bedroom Audio (BT) · 主输出音箱 Primary Speaker 已受保护",
      },
      "日本語": {
        title: "ミニPC Bluetooth",
        pairBtn: "ペアリング許可 (2分)",
        pairingOn: "ペアリング受付中",
        pairedTitle: "ペアリング済みデバイス",
        connected: "接続中",
        disconnected: "未接続",
        connect: "接続",
        disconnect: "切断",
        remove: "削除",
        confirmRm: "削除確定",
        cancel: "キャンセル",
        empty: "他のペアリング済みデバイスはありません",
        footer: "表示名 Bedroom Audio (BT) · メイン出力 Primary Speaker は保護対象",
      },
      "English": {
        title: "Mini PC Bluetooth",
        pairBtn: "Allow Pairing (2m)",
        pairingOn: "Pairing Open",
        pairedTitle: "Paired Devices",
        connected: "Connected",
        disconnected: "Not Connected",
        connect: "Connect",
        disconnect: "Disconnect",
        remove: "Remove",
        confirmRm: "Confirm",
        cancel: "Cancel",
        empty: "No other paired devices",
        footer: "Broadcast: Bedroom Audio (BT) · Primary speaker Primary Speaker is protected",
      },
    }[lang] || {
      title: "Mini PC Bluetooth",
      pairBtn: "Allow Pairing (2m)",
      pairingOn: "Pairing Open",
      pairedTitle: "Paired Devices",
      connected: "Connected",
      disconnected: "Not Connected",
      connect: "Connect",
      disconnect: "Disconnect",
      remove: "Remove",
      confirmRm: "Confirm",
      cancel: "Cancel",
      empty: "No other paired devices",
      footer: "Broadcast: Bedroom Audio (BT) · Primary speaker Primary Speaker is protected",
    };

    const PAIR_SW = "switch.audio_hub_bt_pairing";
    const LIST_ENTITY = "sensor.audio_hub_bt_paired_list";
    const pairOn = this._s(PAIR_SW) === "on";
    const listObj = this._hass.states[LIST_ENTITY];
    const devices = Array.isArray(listObj?.attributes?.devices) ? listObj.attributes.devices : [];

    if (this._confirmSlug && !devices.some((d) => d.slug === this._confirmSlug)) {
      this._confirmSlug = null;
    }

    const rowsHtml = devices.length === 0
      ? `<div class="empty">${T.empty}</div>`
      : devices.map((d) => {
          const isConfirm = this._confirmSlug === d.slug;
          const actionsHtml = isConfirm
            ? `
              <button class="btn danger-solid" data-confirm-rm="${d.slug}">${T.confirmRm}</button>
              <button class="btn ghost" data-cancel-rm="1">${T.cancel}</button>
            `
            : `
              <button class="btn ${d.connected ? "ghost" : "primary"}" data-conn-act="${d.connected ? "disc" : "conn"}" data-slug="${d.slug}">
                ${d.connected ? T.disconnect : T.connect}
              </button>
              <button class="btn danger" data-ask-rm="${d.slug}">${T.remove}</button>
            `;
          return `
            <div class="row ${d.connected ? "is-conn" : ""}">
              <div class="row-left">
                <div class="ico-wrap ${d.connected ? "live" : ""}">
                  <ha-icon icon="${d.icon || "mdi:bluetooth"}"></ha-icon>
                </div>
                <div class="meta">
                  <div class="name">${d.name}</div>
                  <div class="sub ${d.connected ? "live" : ""}">
                    <span class="dot"></span>${d.connected ? T.connected : T.disconnected}
                  </div>
                </div>
              </div>
              <div class="actions">${actionsHtml}</div>
            </div>
          `;
        }).join("");

    this.shadowRoot.innerHTML = `
      <style>
        ha-card {
          padding: 14px;
          background: var(--card-background-color);
          color: var(--primary-text-color);
          border-radius: var(--ha-card-border-radius, 12px);
        }
        .top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding-bottom: 12px;
          border-bottom: 1px solid var(--divider-color);
        }
        .title-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .title-ico {
          --mdc-icon-size: 20px;
          color: #38bdf8;
        }
        .title {
          font-size: 15px;
          font-weight: 700;
          white-space: nowrap;
        }
        .pair-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 11px;
          border-radius: 999px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.1);
          color: var(--primary-text-color);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
          flex-shrink: 0;
        }
        .pair-btn.on {
          border-color: rgba(56, 189, 248, 0.7);
          background: rgba(56, 189, 248, 0.18);
          color: #38bdf8;
        }
        .pair-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #94a3b8;
        }
        .pair-btn.on .pair-dot {
          background: #38bdf8;
          box-shadow: 0 0 6px #38bdf8;
        }
        .sec-hdr {
          display: flex;
          align-items: center;
          gap: 6px;
          margin: 12px 0 8px 0;
          font-size: 12px;
          font-weight: 600;
          color: var(--secondary-text-color);
        }
        .cnt {
          font-size: 10.5px;
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(148, 163, 184, 0.16);
          color: var(--primary-text-color);
        }
        .list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          padding: 9px 10px;
          border-radius: 10px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.05);
        }
        .row.is-conn {
          border-color: rgba(16, 185, 129, 0.4);
          background: rgba(16, 185, 129, 0.06);
        }
        .row-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex: 1;
        }
        .ico-wrap {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(148, 163, 184, 0.14);
          color: var(--secondary-text-color);
          flex-shrink: 0;
          --mdc-icon-size: 18px;
        }
        .ico-wrap.live {
          background: rgba(16, 185, 129, 0.16);
          color: #10b981;
        }
        .meta {
          min-width: 0;
          flex: 1;
        }
        .name {
          font-size: 13px;
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .sub {
          display: flex;
          align-items: center;
          gap: 5px;
          margin-top: 2px;
          font-size: 11px;
          color: var(--secondary-text-color);
        }
        .sub.live {
          color: #10b981;
          font-weight: 600;
        }
        .dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #94a3b8;
        }
        .sub.live .dot {
          background: #10b981;
        }
        .actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .btn {
          padding: 5px 9px;
          border-radius: 7px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          border: 1px solid var(--divider-color);
          background: transparent;
          color: var(--primary-text-color);
          transition: opacity 0.15s ease;
        }
        .btn.primary {
          border-color: rgba(56, 189, 248, 0.55);
          background: rgba(56, 189, 248, 0.12);
          color: #38bdf8;
        }
        .btn.ghost {
          background: rgba(148, 163, 184, 0.1);
        }
        .btn.danger {
          border-color: rgba(239, 68, 68, 0.45);
          color: #ef4444;
          background: rgba(239, 68, 68, 0.06);
        }
        .btn.danger-solid {
          border-color: #ef4444;
          background: #ef4444;
          color: #fff;
        }
        .empty {
          text-align: center;
          padding: 18px 8px;
          font-size: 12px;
          color: var(--secondary-text-color);
        }
        .footer {
          margin-top: 12px;
          padding-top: 9px;
          border-top: 1px solid var(--divider-color);
          font-size: 11px;
          color: var(--secondary-text-color);
        }
      </style>
      <ha-card>
        <div class="top">
          <div class="title-wrap">
            <ha-icon icon="mdi:bluetooth" class="title-ico"></ha-icon>
            <span class="title">${T.title}</span>
          </div>
          <button class="pair-btn ${pairOn ? "on" : ""}" id="btn-pair">
            <span class="pair-dot"></span>
            <span>${pairOn ? T.pairingOn : T.pairBtn}</span>
          </button>
        </div>
        <div class="sec-hdr">
          <span>${T.pairedTitle}</span>
          <span class="cnt">${devices.length}</span>
        </div>
        <div class="list">${rowsHtml}</div>
        <div class="footer">${T.footer}</div>
      </ha-card>
    `;

    const btnPair = this.shadowRoot.getElementById("btn-pair");
    if (btnPair) {
      btnPair.addEventListener("click", () => this._toggle(PAIR_SW));
    }

    this.shadowRoot.querySelectorAll("[data-conn-act]").forEach((el) => {
      el.addEventListener("click", () => {
        const act = el.getAttribute("data-conn-act");
        const slug = el.getAttribute("data-slug");
        const topic = act === "conn"
          ? `smarthome/audio/hub/bt_connect/${slug}`
          : `smarthome/audio/hub/bt_disconnect/${slug}`;
        this._mqttPub(topic, "PRESS");
      });
    });

    this.shadowRoot.querySelectorAll("[data-ask-rm]").forEach((el) => {
      el.addEventListener("click", () => {
        this._confirmSlug = el.getAttribute("data-ask-rm");
        this._render();
      });
    });

    this.shadowRoot.querySelectorAll("[data-cancel-rm]").forEach((el) => {
      el.addEventListener("click", () => {
        this._confirmSlug = null;
        this._render();
      });
    });

    this.shadowRoot.querySelectorAll("[data-confirm-rm]").forEach((el) => {
      el.addEventListener("click", () => {
        const slug = el.getAttribute("data-confirm-rm");
        this._confirmSlug = null;
        this._mqttPub(`smarthome/audio/hub/bt_remove/${slug}`, "PRESS");
        this._render();
      });
    });
  }
}

customElements.define("bluetooth-manager-card", BluetoothManagerCard);
