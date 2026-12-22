class MediaRemoteCard extends HTMLElement {
  constructor() {
    super();
    this._mode = "atv"; // "atv" | "xgimi"
    this._confirmPower = null; // "xgimi" | "atv" | null
  }

  setConfig(config) {
    this._config = config || {};
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
  }

  getCardSize() {
    return 8;
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  _s(id, fallback = "") {
    return this._hass?.states?.[id]?.state ?? fallback;
  }

  _attr(id, key, fallback = null) {
    return this._hass?.states?.[id]?.attributes?.[key] ?? fallback;
  }

  _press(entityId) {
    if (!this._hass || !entityId) return;
    this._hass.callService("button", "press", { entity_id: entityId });
  }

  _atvCmd(cmd, holdSecs = 0) {
    if (!this._hass) return;
    if (this._s("remote.apple_tv") !== "on") {
      this._hass.callService("remote", "turn_on", { entity_id: "remote.apple_tv" });
    }
    const data = { entity_id: "remote.apple_tv", command: cmd };
    if (holdSecs > 0) data.hold_secs = holdSecs;
    this._hass.callService("remote", "send_command", data);
  }

  _atvPowerToggle(isOn) {
    if (!this._hass) return;
    if (this._s("remote.apple_tv") !== "on") {
      this._hass.callService("remote", "turn_on", { entity_id: "remote.apple_tv" });
    }
    this._hass.callService("media_player", isOn ? "turn_off" : "turn_on", {
      entity_id: "media_player.apple_tv",
    });
  }

  _atvLaunchApp(appName) {
    if (!this._hass || !appName) return;
    this._hass.callService("media_player", "select_source", {
      entity_id: "media_player.apple_tv",
      source: appName,
    });
  }

  _render() {
    if (!this._hass || !this.shadowRoot) return;
    const lang = this._s("input_select.dashboard_language", "中文");
    const T = {
      "中文": {
        atv: "Apple TV",
        xgimi: "极米投影",
        on: "在线",
        off: "待机",
        playing: "播放中",
        paused: "已暂停",
        idle: "空闲",
        back: "返回",
        home: "主页",
        playPause: "播放/暂停",
        ctrlCenter: "控制中心",
        settings: "设置",
        menu: "菜单",
        ok: "确认",
        volLabel: "音量",
        mute: "静音",
        projBar: "投影仪快捷控制",
        power: "极米电源",
        atvPower: "ATV 电源",
        focus: "自动对焦",
        source: "输入源",
        apps: "Apple TV 快捷应用",
        confirmXgimi: "确认开关极米电源？",
        confirmAtv: "确认开关 Apple TV？",
        confirm: "确认",
        cancel: "取消",
      },
      "日本語": {
        atv: "Apple TV",
        xgimi: "XGIMI Projector",
        on: "オンライン",
        off: "待機",
        playing: "再生中",
        paused: "一時停止",
        idle: "待機中",
        back: "戻る",
        home: "ホーム",
        playPause: "再生/停止",
        ctrlCenter: "コントロール",
        settings: "設定",
        menu: "メニュー",
        ok: "決定",
        volLabel: "音量",
        mute: "ミュート",
        projBar: "プロジェクター操作",
        power: "XGIMI電源",
        atvPower: "ATV電源",
        focus: "フォーカス",
        source: "入力切替",
        apps: "Apple TV アプリ",
        confirmXgimi: "XGIMIの電源を切替えますか？",
        confirmAtv: "Apple TVの電源を切替えますか？",
        confirm: "実行",
        cancel: "キャンセル",
      },
      "English": {
        atv: "Apple TV",
        xgimi: "XGIMI Projector",
        on: "ON",
        off: "OFF",
        playing: "Playing",
        paused: "Paused",
        idle: "Idle",
        back: "Back",
        home: "Home",
        playPause: "Play/Pause",
        ctrlCenter: "Control",
        settings: "Settings",
        menu: "Menu",
        ok: "OK",
        volLabel: "Volume",
        mute: "Mute",
        projBar: "Projector Controls",
        power: "XGIMI Power",
        atvPower: "ATV Power",
        focus: "Autofocus",
        source: "Input",
        apps: "Apple TV Quick Apps",
        confirmXgimi: "Toggle XGIMI Power?",
        confirmAtv: "Toggle Apple TV Power?",
        confirm: "Confirm",
        cancel: "Cancel",
      },
    }[lang] || {
      atv: "Apple TV", xgimi: "XGIMI Projector", on: "ON", off: "OFF",
      playing: "Playing", paused: "Paused", idle: "Idle",
      back: "Back", home: "Home", playPause: "Play/Pause", ctrlCenter: "Control",
      settings: "Settings", menu: "Menu", ok: "OK", volLabel: "Volume",
      mute: "Mute", projBar: "Projector Controls", power: "XGIMI Power",
      atvPower: "ATV Power", focus: "Autofocus", source: "Input",
      apps: "Apple TV Quick Apps", confirmXgimi: "Toggle XGIMI Power?",
      confirmAtv: "Toggle Apple TV Power?", confirm: "Confirm", cancel: "Cancel",
    };

    const atvMediaSt = this._s("media_player.apple_tv", "off");
    const atvIsOn = !["off", "standby", "unavailable", "unknown", ""].includes(atvMediaSt);
    const atvApp = this._attr("media_player.apple_tv", "app_name", "");
    const atvTitle = this._attr("media_player.apple_tv", "media_title", "");
    const atvSources = this._attr("media_player.apple_tv", "source_list", []) || [];

    const xgOnline = this._s("binary_sensor.xgimi_projector_online") === "on";

    let atvStatusText = T.off;
    if (atvMediaSt === "playing") atvStatusText = atvApp || T.playing;
    else if (atvMediaSt === "paused") atvStatusText = atvApp ? `${atvApp} · ${T.paused}` : T.paused;
    else if (atvIsOn) atvStatusText = atvApp || T.idle;

    const nowLine = atvTitle && (atvMediaSt === "playing" || atvMediaSt === "paused")
      ? `${atvApp ? atvApp + " · " : ""}${atvTitle}`
      : "";

    const preferredApps = ["YouTube", "Cheers", "MiaoProject", "Infuse", "Netflix", "Bilibili", "TV", "Music", "Settings", "App Store"];
    const appChips = [];
    for (const p of preferredApps) {
      const hit = atvSources.find((s) => s.toLowerCase() === p.toLowerCase());
      if (hit && !appChips.includes(hit)) appChips.push(hit);
    }
    for (const s of atvSources) {
      if (appChips.length >= 8) break;
      if (!appChips.includes(s)) appChips.push(s);
    }

    const confirmHtml = this._confirmPower
      ? `
        <div class="confirm-bar">
          <span>${this._confirmPower === "xgimi" ? T.confirmXgimi : T.confirmAtv}</span>
          <div class="confirm-btns">
            <button class="c-btn danger" id="btn-confirm-yes">${T.confirm}</button>
            <button class="c-btn" id="btn-confirm-no">${T.cancel}</button>
          </div>
        </div>
      `
      : "";

    const navRowHtml = this._mode === "atv"
      ? `
        <button class="nav-btn" data-atv="menu"><ha-icon icon="mdi:arrow-left"></ha-icon><span>${T.back}</span></button>
        <button class="nav-btn" data-atv="home"><ha-icon icon="mdi:home"></ha-icon><span>${T.home}</span></button>
        <button class="nav-btn" data-atv="play_pause"><ha-icon icon="mdi:play-pause"></ha-icon><span>${T.playPause}</span></button>
        <button class="nav-btn" data-atv-hold="home"><ha-icon icon="mdi:television-guide"></ha-icon><span>${T.ctrlCenter}</span></button>
      `
      : `
        <button class="nav-btn" data-xg="button.xgimi_projector_back"><ha-icon icon="mdi:arrow-left"></ha-icon><span>${T.back}</span></button>
        <button class="nav-btn" data-xg="button.xgimi_projector_home"><ha-icon icon="mdi:home"></ha-icon><span>${T.home}</span></button>
        <button class="nav-btn" data-xg="button.xgimi_projector_settings"><ha-icon icon="mdi:cog"></ha-icon><span>${T.settings}</span></button>
        <button class="nav-btn" data-xg="button.xgimi_projector_autofocus"><ha-icon icon="mdi:image-filter-center-focus"></ha-icon><span>${T.focus}</span></button>
      `;

    this.shadowRoot.innerHTML = `
      <style>
        ha-card {
          padding: 14px;
          background: var(--card-background-color);
          color: var(--primary-text-color);
          border-radius: var(--ha-card-border-radius, 12px);
        }
        .status-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
          margin-bottom: 10px;
        }
        .dev-pill {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding: 8px 10px;
          border-radius: 10px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.06);
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .dev-pill.active-mode {
          border-color: rgba(56, 189, 248, 0.75);
          background: rgba(56, 189, 248, 0.11);
        }
        .dev-left {
          display: flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
        }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #94a3b8;
          flex-shrink: 0;
        }
        .dot.on {
          background: #10b981;
          box-shadow: 0 0 6px rgba(16, 185, 129, 0.6);
        }
        .dev-txt {
          min-width: 0;
        }
        .dev-name {
          font-size: 12.5px;
          font-weight: 700;
          white-space: nowrap;
        }
        .dev-sub {
          font-size: 10.5px;
          color: var(--secondary-text-color);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .pwr-mini {
          width: 28px;
          height: 28px;
          border-radius: 50%;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.1);
          color: var(--primary-text-color);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          --mdc-icon-size: 16px;
        }
        .pwr-mini.on {
          border-color: rgba(239, 68, 68, 0.5);
          color: #ef4444;
          background: rgba(239, 68, 68, 0.08);
        }
        .now-bar {
          margin-bottom: 10px;
          padding: 6px 10px;
          border-radius: 8px;
          background: rgba(16, 185, 129, 0.1);
          border: 1px solid rgba(16, 185, 129, 0.3);
          color: #10b981;
          font-size: 11.5px;
          font-weight: 600;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .confirm-bar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
          padding: 8px 10px;
          border-radius: 9px;
          background: rgba(239, 68, 68, 0.1);
          border: 1px solid rgba(239, 68, 68, 0.45);
          font-size: 12px;
          font-weight: 600;
        }
        .confirm-btns {
          display: flex;
          gap: 6px;
        }
        .c-btn {
          padding: 4px 10px;
          border-radius: 7px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.14);
          color: var(--primary-text-color);
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .c-btn.danger {
          border-color: #ef4444;
          background: #ef4444;
          color: #fff;
        }
        .dpad-wrap {
          display: flex;
          justify-content: center;
          margin: 8px 0 12px 0;
        }
        .dpad {
          display: grid;
          grid-template-columns: repeat(3, 66px);
          grid-template-rows: repeat(3, 56px);
          gap: 8px;
        }
        .d-btn {
          border-radius: 14px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.09);
          color: var(--primary-text-color);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          --mdc-icon-size: 26px;
          transition: transform 0.08s ease, background 0.12s ease;
        }
        .d-btn:active {
          transform: scale(0.93);
          background: rgba(56, 189, 248, 0.22);
        }
        .d-btn.ok {
          border-radius: 50%;
          border-color: rgba(56, 189, 248, 0.65);
          background: rgba(56, 189, 248, 0.15);
          color: #38bdf8;
          font-size: 13px;
          font-weight: 700;
        }
        .nav-row {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 7px;
          margin-bottom: 10px;
        }
        .nav-btn {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          padding: 9px 4px;
          border-radius: 10px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.07);
          color: var(--primary-text-color);
          font-size: 10.5px;
          font-weight: 600;
          cursor: pointer;
          --mdc-icon-size: 19px;
        }
        .nav-btn:active {
          background: rgba(56, 189, 248, 0.18);
        }
        .vol-row {
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          gap: 8px;
          align-items: center;
          margin-bottom: 12px;
        }
        .vol-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 9px 10px;
          border-radius: 10px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.08);
          color: var(--primary-text-color);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          --mdc-icon-size: 18px;
        }
        .vol-btn:active {
          background: rgba(56, 189, 248, 0.18);
        }
        .sec-lbl {
          font-size: 11px;
          font-weight: 600;
          color: var(--secondary-text-color);
          margin: 8px 0 6px 0;
        }
        .proj-single {
          display: grid;
          grid-template-columns: 1fr;
        }
        .app-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .app-chip {
          padding: 5px 10px;
          border-radius: 999px;
          border: 1px solid var(--divider-color);
          background: rgba(148, 163, 184, 0.08);
          color: var(--primary-text-color);
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .app-chip.active {
          border-color: rgba(16, 185, 129, 0.65);
          background: rgba(16, 185, 129, 0.15);
          color: #10b981;
        }
      </style>
      <ha-card>
        <div class="status-row">
          <div class="dev-pill ${this._mode === "atv" ? "active-mode" : ""}" data-mode="atv">
            <div class="dev-left">
              <span class="dot ${atvIsOn ? "on" : ""}"></span>
              <div class="dev-txt">
                <div class="dev-name">${T.atv}</div>
                <div class="dev-sub">${atvStatusText}</div>
              </div>
            </div>
            <button class="pwr-mini ${atvIsOn ? "on" : ""}" id="btn-ask-atv-pwr" title="${T.atvPower}">
              <ha-icon icon="mdi:power"></ha-icon>
            </button>
          </div>
          <div class="dev-pill ${this._mode === "xgimi" ? "active-mode" : ""}" data-mode="xgimi">
            <div class="dev-left">
              <span class="dot ${xgOnline ? "on" : ""}"></span>
              <div class="dev-txt">
                <div class="dev-name">${T.xgimi}</div>
                <div class="dev-sub">${xgOnline ? T.on : T.off}</div>
              </div>
            </div>
            <button class="pwr-mini ${xgOnline ? "on" : ""}" id="btn-ask-xg-pwr" title="${T.power}">
              <ha-icon icon="mdi:power"></ha-icon>
            </button>
          </div>
        </div>

        ${confirmHtml}
        ${nowLine ? `<div class="now-bar">▶ ${nowLine}</div>` : ""}

        <div class="dpad-wrap">
          <div class="dpad">
            <div></div>
            <button class="d-btn" data-dir="up"><ha-icon icon="mdi:chevron-up"></ha-icon></button>
            <div></div>
            <button class="d-btn" data-dir="left"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
            <button class="d-btn ok" data-dir="ok">${T.ok}</button>
            <button class="d-btn" data-dir="right"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
            <div></div>
            <button class="d-btn" data-dir="down"><ha-icon icon="mdi:chevron-down"></ha-icon></button>
            <div></div>
          </div>
        </div>

        <div class="nav-row">${navRowHtml}</div>

        <div class="sec-lbl">${T.volLabel}</div>
        <div class="vol-row">
          <button class="vol-btn" data-xg="button.xgimi_projector_vol_down"><ha-icon icon="mdi:volume-minus"></ha-icon></button>
          <button class="vol-btn" data-xg="button.xgimi_projector_mute"><ha-icon icon="mdi:volume-off"></ha-icon><span>${T.mute}</span></button>
          <button class="vol-btn" data-xg="button.xgimi_projector_vol_up"><ha-icon icon="mdi:volume-plus"></ha-icon></button>
        </div>

        ${this._mode === "atv" && appChips.length ? `
          <div class="sec-lbl">${T.apps}</div>
          <div class="app-row">
            ${appChips.map((a) => `<button class="app-chip ${atvApp === a ? "active" : ""}" data-app="${a}">${a}</button>`).join("")}
          </div>
        ` : ""}
      </ha-card>
    `;

    this.shadowRoot.querySelectorAll("[data-mode]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".pwr-mini")) return;
        this._mode = el.getAttribute("data-mode");
        this._render();
      });
    });

    const askXg = this.shadowRoot.getElementById("btn-ask-xg-pwr");
    if (askXg) askXg.addEventListener("click", (e) => { e.stopPropagation(); this._confirmPower = "xgimi"; this._render(); });

    const askAtv = this.shadowRoot.getElementById("btn-ask-atv-pwr");
    if (askAtv) askAtv.addEventListener("click", (e) => { e.stopPropagation(); this._confirmPower = "atv"; this._render(); });

    const cNo = this.shadowRoot.getElementById("btn-confirm-no");
    if (cNo) cNo.addEventListener("click", () => { this._confirmPower = null; this._render(); });

    const cYes = this.shadowRoot.getElementById("btn-confirm-yes");
    if (cYes) cYes.addEventListener("click", () => {
      const target = this._confirmPower;
      this._confirmPower = null;
      if (target === "xgimi") this._press("button.xgimi_projector_power");
      else if (target === "atv") this._atvPowerToggle(atvIsOn);
      this._render();
    });

    const dirMapAtv = { up: "up", down: "down", left: "left", right: "right", ok: "select" };
    const dirMapXg = {
      up: "button.xgimi_projector_up",
      down: "button.xgimi_projector_down",
      left: "button.xgimi_projector_left",
      right: "button.xgimi_projector_right",
      ok: "button.xgimi_projector_ok",
    };

    this.shadowRoot.querySelectorAll("[data-dir]").forEach((el) => {
      el.addEventListener("click", () => {
        const d = el.getAttribute("data-dir");
        if (this._mode === "atv") this._atvCmd(dirMapAtv[d]);
        else this._press(dirMapXg[d]);
      });
    });

    this.shadowRoot.querySelectorAll("[data-atv]").forEach((el) => {
      el.addEventListener("click", () => this._atvCmd(el.getAttribute("data-atv")));
    });

    this.shadowRoot.querySelectorAll("[data-atv-hold]").forEach((el) => {
      el.addEventListener("click", () => this._atvCmd(el.getAttribute("data-atv-hold"), 1));
    });

    this.shadowRoot.querySelectorAll("[data-xg]").forEach((el) => {
      el.addEventListener("click", () => this._press(el.getAttribute("data-xg")));
    });

    this.shadowRoot.querySelectorAll("[data-app]").forEach((el) => {
      el.addEventListener("click", () => {
        this._mode = "atv";
        this._atvLaunchApp(el.getAttribute("data-app"));
      });
    });
  }
}

customElements.define("media-remote-card", MediaRemoteCard);
