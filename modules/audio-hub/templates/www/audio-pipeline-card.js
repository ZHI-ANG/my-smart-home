class AudioPipelineCard extends HTMLElement {
  constructor() {
    super();
    this._selected = "dsp";
    this._dragging = false;
  }

  setConfig(config) {
    this._config = config || {};
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
  }

  getCardSize() {
    return 6;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._dragging) {
      this._render();
    }
  }

  _s(id, fallback = "") {
    return this._hass?.states?.[id]?.state ?? fallback;
  }

  _toggle(entityId) {
    if (!this._hass || !entityId) return;
    this._hass.callService("switch", "toggle", { entity_id: entityId });
  }

  _setNumber(entityId, value) {
    if (!this._hass || !entityId) return;
    this._hass.callService("number", "set_value", { entity_id: entityId, value: Number(value) });
  }

  _mqttPub(topic, payload) {
    if (!this._hass) return;
    this._hass.callService("mqtt", "publish", { topic, payload: String(payload) });
  }

  _loadCustomEq() {
    try {
      const raw = localStorage.getItem("bedroom_audio_custom_eq");
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length === 3) return arr.map((v) => Math.max(-12, Math.min(12, Math.round(Number(v) || 0))));
      }
    } catch (e) {}
    return [0, 0, 0];
  }

  _saveCustomEq(vals) {
    try {
      localStorage.setItem("bedroom_audio_custom_eq", JSON.stringify(vals));
    } catch (e) {}
  }

  _render() {
    if (!this._hass || !this.shadowRoot) return;
    const lang = this._s("input_select.dashboard_language", "中文");
    const T = {
      "中文": {
        title: "音频信号链", inp: "输入 INPUT", dsp: "混音 & EQ", out: "输出 OUTPUT",
        ma: "音乐 (MA)", btEmpty: "蓝牙 (未连接)", pc: "迷你主机", live: "播放中", idle: "空闲",
        playing: "播放中", paused: "已暂停", off: "已关", on: "已启", gain: "输入增益", vol: "输出音量",
        reset0: "归零 0 dB", eqTitle: "3段参量均衡器 (EQ)", bass: "低音 100Hz", mid: "中音 1kHz", treble: "高音 8kHz",
        pFlat: "直通", pBass: "低音", pVocal: "人声", pCinema: "影院", pCustom: "自定义", resetCustom: "重置自定义",
        auxSub: "AUX 有线", toBt: "切回蓝牙", toAux: "切到 AUX",
      },
      "日本語": {
        title: "オーディオ信号チェーン", inp: "入力 INPUT", dsp: "DSP & EQ", out: "出力 OUTPUT",
        ma: "音楽 (MA)", btEmpty: "Bluetooth (未接続)", pc: "ミニPC", live: "再生中", idle: "待機",
        playing: "再生中", paused: "一時停止", off: "OFF", on: "ON", gain: "入力ゲイン", vol: "出力音量",
        reset0: "0 dB", eqTitle: "3バンド EQ (PipeWire)", bass: "低音 100Hz", mid: "中音 1kHz", treble: "高音 8kHz",
        pFlat: "フラット", pBass: "低音", pVocal: "ボーカル", pCinema: "シネマ", pCustom: "カスタム", resetCustom: "カスタム初期化",
        auxSub: "AUX 有線", toBt: "BTへ切替", toAux: "AUXへ切替",
      },
      "English": {
        title: "Audio Signal Pipeline", inp: "INPUT", dsp: "DSP & EQ", out: "OUTPUT",
        ma: "Music (MA)", btEmpty: "Bluetooth (None)", pc: "Mini PC", live: "LIVE", idle: "IDLE",
        playing: "Playing", paused: "Paused", off: "OFF", on: "ON", gain: "Input Gain", vol: "Output Volume",
        reset0: "0 dB", eqTitle: "3-Band Parametric EQ", bass: "Bass 100Hz", mid: "Mid 1kHz", treble: "Treble 8kHz",
        pFlat: "Flat", pBass: "Bass+", pVocal: "Vocal", pCinema: "Cinema", pCustom: "Custom", resetCustom: "Reset Custom",
        auxSub: "AUX Wired", toBt: "Use BT", toAux: "Use AUX",
      },
    }[lang] || {
      title: "Audio Signal Pipeline", inp: "INPUT", dsp: "DSP & EQ", out: "OUTPUT",
      ma: "Music (MA)", btEmpty: "Bluetooth (None)", pc: "Mini PC", live: "LIVE", idle: "IDLE",
      playing: "Playing", paused: "Paused", off: "OFF", on: "ON", gain: "Input Gain", vol: "Output Volume",
      reset0: "0 dB", eqTitle: "3-Band Parametric EQ", bass: "Bass 100Hz", mid: "Mid 1kHz", treble: "Treble 8kHz",
      pFlat: "Flat", pBass: "Bass+", pVocal: "Vocal", pCinema: "Cinema", pCustom: "Custom", resetCustom: "Reset Custom",
      auxSub: "AUX Wired", toBt: "Use BT", toAux: "Use AUX",
    };

    const EQ_SW = "switch.audio_hub_eq_enable";
    const AUX_SW = "switch.audio_hub_aux_mode";
    const auxOn = this._s(AUX_SW) === "on";
    const EQ_BASS = "number.audio_hub_eq_bass";
    const EQ_MID = "number.audio_hub_eq_mid";
    const EQ_TREBLE = "number.audio_hub_eq_treble";

    const eqOn = this._s(EQ_SW, "on") === "on";
    const bVal = Math.round(parseFloat(this._s(EQ_BASS, "0")) || 0);
    const mVal = Math.round(parseFloat(this._s(EQ_MID, "0")) || 0);
    const tVal = Math.round(parseFloat(this._s(EQ_TREBLE, "0")) || 0);
    const fmtS = (v) => `${v > 0 ? "+" : ""}${v}`;
    const eqChip = !eqOn ? "EQ: Bypass" : (bVal === 0 && mVal === 0 && tVal === 0 ? "EQ: Flat" : `EQ ${fmtS(bVal)}/${fmtS(mVal)}/${fmtS(tVal)}`);

    const activeSrc = this._s("sensor.audio_hub_source", "");
    const isIdle = !activeSrc || activeSrc.includes("空闲") || activeSrc === "unknown" || activeSrc === "unavailable";

    const maObj = this._hass?.states?.["media_player.bedroom_audio_ma"];
    const maSt = maObj?.state || "idle";
    const maArtist = maObj?.attributes?.media_artist || "";
    const maTitle = maObj?.attributes?.media_title || "";
    const maTrack = maArtist && maTitle ? `${maArtist} - ${maTitle}` : (maTitle || maArtist);

    const dlnaObj = this._hass?.states?.["media_player.audio_hub_dlna"];
    const dlnaSt = dlnaObj?.state || "idle";
    const dlnaTitle = dlnaObj?.attributes?.media_title || "";

    const btDevsRaw = this._hass?.states?.["sensor.audio_hub_bt_inputs"]?.attributes?.devices || [];

    const inputs = [
      {
        id: "ma", name: T.ma, kind: "input",
        sw: "switch.audio_hub_src_ma_mute",
        num: "number.audio_hub_src_ma_vol",
        on: this._s("switch.audio_hub_src_ma_mute") === "on",
        active: activeSrc.includes("Music Assistant") && !activeSrc.includes("Music Assistant(已禁用)"),
        dbVal: Math.round(parseFloat(this._s("number.audio_hub_src_ma_vol", "0")) || 0),
      },
      {
        id: "airplay", name: "AirPlay 2", kind: "input",
        sw: "switch.audio_hub_src_airplay_mute",
        num: "number.audio_hub_src_airplay_vol",
        on: this._s("switch.audio_hub_src_airplay_mute") === "on",
        active: activeSrc.includes("AirPlay") && !activeSrc.includes("AirPlay 2(已禁用)"),
        dbVal: Math.round(parseFloat(this._s("number.audio_hub_src_airplay_vol", "0")) || 0),
      },
      {
        id: "dlna", name: "DLNA", kind: "input",
        sw: "switch.audio_hub_src_dlna_mute",
        num: "number.audio_hub_src_dlna_vol",
        on: this._s("switch.audio_hub_src_dlna_mute") === "on",
        active: activeSrc.includes("DLNA") && !activeSrc.includes("DLNA(已禁用)"),
        dbVal: Math.round(parseFloat(this._s("number.audio_hub_src_dlna_vol", "0")) || 0),
      },
    ];

    if (btDevsRaw.length > 0) {
      for (const bd of btDevsRaw) {
        inputs.push({
          id: `bt_${bd.slug}`,
          slug: bd.slug,
          name: bd.name,
          icon: "mdi:bluetooth",
          rawName: bd.name,
          codec: bd.codec || "BT",
          kind: "bt_input",
          on: Boolean(bd.on),
          active: Boolean(bd.active),
          dbVal: Math.round(Number(bd.db) || 0),
          nowPlaying: bd.now_playing || "",
          avrcpStatus: bd.avrcp_status || "",
        });
      }
    } else {
      inputs.push({
        id: "bt_none",
        name: T.btEmpty,
        icon: "mdi:bluetooth",
        kind: "placeholder",
        on: false,
        active: false,
        dbVal: 0,
      });
    }

    const jblBatt = this._s("sensor.audio_hub_battery", "");
    const jblChg = this._s("binary_sensor.audio_hub_charging") === "on";
    const jblConn = this._s("binary_sensor.audio_hub_connected") === "on";
    const battIcon = jblChg ? "⚡" : "🔋";
    const outputs = [
      {
        id: "jbl", name: "Primary Speaker", kind: "output",
        icon: auxOn ? "mdi:audio-input-stereo-minijack" : "mdi:bluetooth",
        sw: "switch.audio_hub_out_primary",
        num: "number.audio_hub_volume",
        on: this._s("switch.audio_hub_out_primary") === "on",
        sub: auxOn ? T.auxSub : (jblConn ? (jblBatt && jblBatt !== "unknown" && jblBatt !== "unavailable" ? `${battIcon}${jblBatt}%` : "BT OK") : "OFFLINE"),
      },
    ];
    if (!auxOn) {
      outputs.push({
        id: "pc", name: T.pc, kind: "output",
        sw: "switch.audio_hub_out_pc",
        num: "number.audio_hub_pc_volume",
        on: this._s("switch.audio_hub_out_pc") === "on",
        sub: "ALSA",
      });
    }

    const maIsLive = inputs[0].on && (inputs[0].active || maSt === "playing");
    const maStatus = !inputs[0].on ? T.off : (maSt === "playing" ? (maTrack || T.playing) : (maSt === "paused" ? (maTrack ? `${T.paused}: ${maTrack}` : T.paused) : (inputs[0].active ? T.playing : T.idle)));

    const apNow = this._s("sensor.audio_hub_now_playing", "");
    const hasApMeta = apNow && apNow !== "空闲" && apNow !== "unknown" && apNow !== "unavailable";
    const apStatus = !inputs[1].on ? T.off : (hasApMeta ? apNow : (inputs[1].active ? T.playing : T.idle));

    const dlnaStatus = !inputs[2].on ? T.off : (dlnaSt === "playing" ? (dlnaTitle || T.playing) : (dlnaSt === "paused" ? (dlnaTitle ? `${T.paused}: ${dlnaTitle}` : T.paused) : T.idle));

    const statusRows = [
      { name: T.ma, val: maStatus, live: maIsLive },
      { name: "AirPlay 2", val: apStatus, live: inputs[1].on && apStatus !== T.idle && apStatus !== "空闲" },
      { name: "DLNA", val: dlnaStatus, live: inputs[2].on && (dlnaSt === "playing" || dlnaSt === "paused") },
    ];
    for (const bd of btDevsRaw) {
      const bValText = !bd.on ? T.off : (bd.now_playing ? bd.now_playing : (bd.active ? T.playing : T.idle));
      statusRows.push({
        name: `${bd.name} (${bd.codec || "BT"})`,
        icon: "mdi:bluetooth",
        val: bValText,
        live: Boolean(bd.on && bd.active),
      });
    }

    const allNodes = [...inputs, ...outputs];
    let selNode = allNodes.find((n) => n.id === this._selected);
    if (this._selected !== "dsp" && (!selNode || selNode.kind === "placeholder")) {
      this._selected = "dsp";
      selNode = null;
    }

    const fmtDbVal = (v) => `${v > 0 ? "+" : ""}${v} dB`;
    const fmtPct = (id) => {
      const v = parseFloat(this._s(id, "0"));
      return isNaN(v) ? "--%" : `${Math.round(v)}%`;
    };

    const builtinPresets = [
      { key: "flat", label: T.pFlat, vals: [0, 0, 0] },
      { key: "bass", label: T.pBass, vals: [5, 0, 1] },
      { key: "vocal", label: T.pVocal, vals: [-2, 4, 2] },
      { key: "cinema", label: T.pCinema, vals: [4, 2, 3] },
    ];
    const matchesBuiltin = builtinPresets.some((p) => bVal === p.vals[0] && mVal === p.vals[1] && tVal === p.vals[2]);
    const isCustomActive = eqOn && !matchesBuiltin;

    let drawerHtml = "";
    if (this._selected === "dsp") {
      drawerHtml = `
        <div class="drawer">
          <div class="drawer-hdr">
            <span>🎛️ ${T.eqTitle}</span>
            <div class="drawer-actions">
              <button class="mini-btn" id="btn-reset-custom">${T.resetCustom}</button>
              <button class="mini-btn ${eqOn ? "active" : ""}" id="btn-eq-toggle">EQ ${eqOn ? T.on : T.off}</button>
            </div>
          </div>
          <div class="preset-row">
            ${builtinPresets.map((p) => {
              const match = eqOn && bVal === p.vals[0] && mVal === p.vals[1] && tVal === p.vals[2];
              return `<button class="preset-btn ${match ? "active" : ""}" data-preset="${p.vals.join(",")}">${p.label}</button>`;
            }).join("")}
            <button class="preset-btn ${isCustomActive ? "active" : ""}" id="btn-custom-preset">${T.pCustom}</button>
          </div>
          <div class="eq-sliders ${eqOn ? "" : "dim"}">
            <div class="eq-row">
              <span class="eq-lbl">${T.bass}</span>
              <input type="range" class="eq-rng" data-band="0" data-ent="${EQ_BASS}" min="-12" max="12" step="1" value="${bVal}" />
              <span class="slider-val" data-val-for="${EQ_BASS}">${fmtS(bVal)} dB</span>
            </div>
            <div class="eq-row">
              <span class="eq-lbl">${T.mid}</span>
              <input type="range" class="eq-rng" data-band="1" data-ent="${EQ_MID}" min="-12" max="12" step="1" value="${mVal}" />
              <span class="slider-val" data-val-for="${EQ_MID}">${fmtS(mVal)} dB</span>
            </div>
            <div class="eq-row">
              <span class="eq-lbl">${T.treble}</span>
              <input type="range" class="eq-rng" data-band="2" data-ent="${EQ_TREBLE}" min="-12" max="12" step="1" value="${tVal}" />
              <span class="slider-val" data-val-for="${EQ_TREBLE}">${fmtS(tVal)} dB</span>
            </div>
          </div>
        </div>
      `;
    } else if (selNode) {
      const isInput = selNode.kind === "input" || selNode.kind === "bt_input";
      const min = isInput ? -24 : 0;
      const max = isInput ? 12 : 100;
      const step = isInput ? 1 : 2;
      const curVal = isInput ? selNode.dbVal : Math.round(parseFloat(this._s(selNode.num, "0")) || 0);
      const valText = isInput ? fmtDbVal(curVal) : fmtPct(selNode.num);
      const dispName = selNode.kind === "bt_input" ? `<ha-icon icon="mdi:bluetooth" class="bt-ico"></ha-icon>${selNode.rawName} (${selNode.codec})` : selNode.name;
      drawerHtml = `
        <div class="drawer">
          <div class="drawer-hdr">
            <span>${dispName} · ${isInput ? T.gain : T.vol}</span>
            <div class="drawer-actions">
              ${isInput ? `<button class="mini-btn" id="btn-zero-one">${T.reset0}</button>` : ""}
              ${selNode.id === "jbl" ? `<button class="mini-btn" id="btn-toggle-aux">${auxOn ? T.toBt : T.toAux}</button>` : ""}
              <button class="mini-btn ${selNode.on ? "active" : ""}" id="btn-toggle-sel">${selNode.on ? T.on : T.off}</button>
            </div>
          </div>
          <div class="slider-wrap">
            <input type="range" id="inline-slider" min="${min}" max="${max}" step="${step}" value="${curVal}" />
            <span class="slider-val" id="inline-val">${valText}</span>
          </div>
        </div>
      `;
    }

    const html = `
      <style>
        ha-card { padding: 12px; background: var(--card-background-color); color: var(--primary-text-color); border-radius: var(--ha-card-border-radius, 12px); }
        .hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; font-size: 13px; font-weight: 600; }
        .status-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; padding: 2px 8px; border-radius: 999px; background: ${!isIdle ? "rgba(16, 185, 129, 0.16)" : "rgba(148, 163, 184, 0.14)"}; color: ${!isIdle ? "#10b981" : "var(--secondary-text-color)"}; border: 1px solid ${!isIdle ? "rgba(16, 185, 129, 0.4)" : "var(--divider-color)"}; }
        .dot { width: 6px; height: 6px; border-radius: 50%; background: ${!isIdle ? "#10b981" : "#94a3b8"}; }
        .chain { display: grid; grid-template-columns: 1fr 16px 1.05fr 16px 1fr; align-items: center; gap: 2px; }
        .col-title { font-size: 9.5px; text-transform: uppercase; color: var(--secondary-text-color); text-align: center; margin-bottom: 5px; letter-spacing: 0.5px; }
        .stack { display: flex; flex-direction: column; gap: 6px; }
        .pedal { padding: 6px 7px; border-radius: 9px; border: 1.5px solid var(--divider-color); background: rgba(148, 163, 184, 0.06); cursor: pointer; transition: all 0.15s ease; user-select: none; }
        .pedal.on { border-color: rgba(56, 189, 248, 0.5); background: rgba(56, 189, 248, 0.07); }
        .pedal.live { border-color: #10b981; background: rgba(16, 185, 129, 0.12); }
        .pedal.off { opacity: 0.48; }
        .pedal.selected, .dsp-box.selected { outline: 2px solid #f59e0b; outline-offset: 1px; }
        .p-name { font-size: 11px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bt-ico { --mdc-icon-size: 13px; color: #38bdf8; vertical-align: -2px; margin-right: 2px; }
        .pedal.off .bt-ico { color: var(--secondary-text-color); }
        .p-val { display: flex; justify-content: space-between; align-items: center; margin-top: 3px; font-size: 10px; color: var(--secondary-text-color); font-variant-numeric: tabular-nums; }
        .p-badge { font-weight: 600; color: var(--primary-text-color); }
        .dsp-box { padding: 9px 7px; border-radius: 10px; border: 1.5px solid ${!isIdle ? "rgba(16, 185, 129, 0.65)" : "rgba(139, 92, 246, 0.45)"}; background: ${!isIdle ? "rgba(16, 185, 129, 0.09)" : "rgba(139, 92, 246, 0.07)"}; text-align: center; cursor: pointer; }
        .dsp-name { font-size: 11px; font-weight: 700; margin-bottom: 5px; }
        .chip { display: block; font-size: 9px; padding: 2px 4px; margin-top: 3px; border-radius: 5px; background: rgba(148, 163, 184, 0.14); color: var(--primary-text-color); }
        .chip.eq-on { background: rgba(139, 92, 246, 0.22); color: #a78bfa; font-weight: 600; }
        .arrow { text-align: center; font-size: 12px; font-weight: 700; color: ${!isIdle ? "#10b981" : "var(--secondary-text-color)"}; opacity: ${!isIdle ? "1" : "0.45"}; }
        .drawer { margin-top: 12px; padding: 10px 11px; border-radius: 10px; background: rgba(148, 163, 184, 0.09); border: 1px solid var(--divider-color); }
        .drawer-hdr { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 600; margin-bottom: 8px; }
        .drawer-actions { display: flex; gap: 6px; }
        .mini-btn, .preset-btn { font-size: 11px; padding: 3px 8px; border-radius: 7px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: var(--primary-text-color); cursor: pointer; }
        .mini-btn.active, .preset-btn.active { border-color: rgba(16, 185, 129, 0.6); color: #10b981; background: rgba(16, 185, 129, 0.12); font-weight: 600; }
        .preset-row { display: grid; grid-template-columns: repeat(5, 1fr); gap: 5px; margin-bottom: 10px; }
        .preset-btn { padding: 5px 2px; text-align: center; font-size: 10.5px; }
        .eq-sliders { display: flex; flex-direction: column; gap: 8px; }
        .eq-sliders.dim { opacity: 0.45; }
        .eq-row { display: flex; align-items: center; gap: 8px; }
        .eq-lbl { min-width: 68px; font-size: 11px; color: var(--secondary-text-color); }
        .slider-wrap { display: flex; align-items: center; gap: 10px; }
        input[type="range"] { flex: 1; height: 4px; accent-color: #38bdf8; cursor: pointer; }
        .now-list { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--divider-color); display: flex; flex-direction: column; gap: 4px; }
        .now-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 11px; }
        .now-src { color: var(--secondary-text-color); font-weight: 600; flex-shrink: 0; }
        .now-val { text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--secondary-text-color); }
        .now-val.live { color: #10b981; font-weight: 600; }
        .slider-val { min-width: 44px; text-align: right; font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
      </style>
      <ha-card>
        <div class="hdr">
          <span>🎛️ ${T.title}</span>
          <span class="status-pill"><span class="dot"></span>${!isIdle ? T.live : T.idle}</span>
        </div>
        <div class="chain">
          <div>
            <div class="col-title">${T.inp}</div>
            <div class="stack">
              ${inputs.map((i) => `
                <div class="pedal ${i.active ? "live" : (i.on ? "on" : "off")} ${this._selected === i.id ? "selected" : ""}" data-select="${i.kind === "placeholder" ? "" : i.id}">
                  <div class="p-name">${i.icon ? `<ha-icon icon="${i.icon}" class="bt-ico"></ha-icon>` : ""}${i.name}</div>
                  <div class="p-val">
                    <span>${i.kind === "placeholder" ? T.idle : (i.on ? "ON" : T.off)}</span>
                    <span class="p-badge">${i.kind === "placeholder" ? "--" : fmtDbVal(i.dbVal)}</span>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="arrow">➜</div>

          <div>
            <div class="col-title">${T.dsp}</div>
            <div class="dsp-box ${this._selected === "dsp" ? "selected" : ""}" data-select="dsp">
              <div class="dsp-name">PipeWire Bus</div>
              <span class="chip">35Hz HPF · Headroom</span>
              <span class="chip">R128 -14 LUFS</span>
              <span class="chip ${eqOn && (bVal || mVal || tVal) ? "eq-on" : ""}">${eqChip}</span>
            </div>
          </div>

          <div class="arrow">➜</div>

          <div>
            <div class="col-title">${T.out}</div>
            <div class="stack">
              ${outputs.map((o) => `
                <div class="pedal ${o.on && !isIdle ? "live" : (o.on ? "on" : "off")} ${this._selected === o.id ? "selected" : ""}" data-select="${o.id}">
                  <div class="p-name">${o.icon ? `<ha-icon icon="${o.icon}" class="bt-ico"></ha-icon>` : ""}${o.name}</div>
                  <div class="p-val">
                    <span>${o.on ? o.sub : T.off}</span>
                    <span class="p-badge">${fmtPct(o.num)}</span>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        </div>
        ${drawerHtml}
        <div class="now-list">
          ${statusRows.map((r) => `
            <div class="now-row">
              <span class="now-src">${r.icon ? `<ha-icon icon="${r.icon}" class="bt-ico"></ha-icon>` : ""}${r.name}</span>
              <span class="now-val ${r.live ? "live" : ""}">${r.val}</span>
            </div>
          `).join("")}
        </div>
      </ha-card>
    `;

    this.shadowRoot.innerHTML = html;

    this.shadowRoot.querySelectorAll("[data-select]").forEach((el) => {
      const sel = el.getAttribute("data-select");
      if (!sel) return;
      el.addEventListener("click", () => {
        this._selected = sel;
        this._render();
      });
    });

    const slider = this.shadowRoot.getElementById("inline-slider");
    const valEl = this.shadowRoot.getElementById("inline-val");
    if (slider && selNode) {
      const isInput = selNode.kind === "input" || selNode.kind === "bt_input";
      slider.addEventListener("input", (e) => {
        this._dragging = true;
        const v = Number(e.target.value);
        valEl.textContent = isInput ? `${v > 0 ? "+" : ""}${v} dB` : `${v}%`;
      });
      slider.addEventListener("change", (e) => {
        this._dragging = false;
        if (selNode.kind === "bt_input") {
          this._mqttPub(`smarthome/audio/hub/btin/${selNode.slug}/vol/set`, e.target.value);
        } else {
          this._setNumber(selNode.num, e.target.value);
        }
      });
    }

    this.shadowRoot.querySelectorAll(".eq-rng").forEach((el) => {
      const ent = el.getAttribute("data-ent");
      const bandIdx = Number(el.getAttribute("data-band"));
      const vSpan = this.shadowRoot.querySelector(`[data-val-for="${ent}"]`);
      el.addEventListener("input", (e) => {
        this._dragging = true;
        const v = Number(e.target.value);
        if (vSpan) vSpan.textContent = `${v > 0 ? "+" : ""}${v} dB`;
      });
      el.addEventListener("change", (e) => {
        this._dragging = false;
        const v = Number(e.target.value);
        const nextVals = [bVal, mVal, tVal];
        nextVals[bandIdx] = v;
        this._saveCustomEq(nextVals);
        if (!eqOn) this._hass.callService("switch", "turn_on", { entity_id: EQ_SW });
        this._setNumber(ent, v);
      });
    });

    const btnEqToggle = this.shadowRoot.getElementById("btn-eq-toggle");
    if (btnEqToggle) btnEqToggle.addEventListener("click", () => this._toggle(EQ_SW));

    this.shadowRoot.querySelectorAll("[data-preset]").forEach((el) => {
      el.addEventListener("click", () => {
        const [b, m, t] = el.getAttribute("data-preset").split(",").map(Number);
        if (!eqOn) this._hass.callService("switch", "turn_on", { entity_id: EQ_SW });
        this._setNumber(EQ_BASS, b);
        this._setNumber(EQ_MID, m);
        this._setNumber(EQ_TREBLE, t);
      });
    });

    const btnCustom = this.shadowRoot.getElementById("btn-custom-preset");
    if (btnCustom) {
      btnCustom.addEventListener("click", () => {
        const [b, m, t] = this._loadCustomEq();
        if (!eqOn) this._hass.callService("switch", "turn_on", { entity_id: EQ_SW });
        this._setNumber(EQ_BASS, b);
        this._setNumber(EQ_MID, m);
        this._setNumber(EQ_TREBLE, t);
      });
    }

    const btnResetCustom = this.shadowRoot.getElementById("btn-reset-custom");
    if (btnResetCustom) {
      btnResetCustom.addEventListener("click", () => {
        this._saveCustomEq([0, 0, 0]);
        this._setNumber(EQ_BASS, 0);
        this._setNumber(EQ_MID, 0);
        this._setNumber(EQ_TREBLE, 0);
      });
    }

    const btnToggle = this.shadowRoot.getElementById("btn-toggle-sel");
    if (btnToggle && selNode) {
      btnToggle.addEventListener("click", () => {
        if (selNode.kind === "bt_input") {
          this._mqttPub(`smarthome/audio/hub/btin/${selNode.slug}/mute/set`, selNode.on ? "ON" : "OFF");
        } else {
          this._toggle(selNode.sw);
        }
      });
    }

    const btnToggleAux = this.shadowRoot.getElementById("btn-toggle-aux");
    if (btnToggleAux) {
      btnToggleAux.addEventListener("click", () => this._toggle(AUX_SW));
    }

    const btnZeroOne = this.shadowRoot.getElementById("btn-zero-one");
    if (btnZeroOne && selNode) {
      btnZeroOne.addEventListener("click", () => {
        if (selNode.kind === "bt_input") {
          this._mqttPub(`smarthome/audio/hub/btin/${selNode.slug}/vol/set`, "0");
        } else {
          this._setNumber(selNode.num, 0);
        }
      });
    }
  }
}

customElements.define("audio-pipeline-card", AudioPipelineCard);
