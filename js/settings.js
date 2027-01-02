// 設定の既定値・キー割り当て・保存と読み込み
(function () {
  const CF = window.CF;
  const KEY = 'cubeforge.settings';

  CF.DEFAULTS = {
    lang: 'auto',          // auto / ja / en / zh / ko / es
    mode: 'survival',      // survival / creative
    quality: 'auto',       // 描画品質：auto / low / normal / high（軽い端末では auto が low になる）
    renderChunks: 5,       // 描画半径（チャンク数）
    shadows: 'high',       // リアル表現が有効なときだけ使う：off / low / high
    ao: true,              // リアル表現が有効なときだけ使う
    texture: true,         // リアル表現が有効なときだけ使う
    stars: true,
    clouds: true,
    fov: 72,
    showFps: false,
    sound: true,
    volume: 0.6,
    sensitivity: 1,        // マウスの視点感度
    invertY: false,
    padSens: 1,            // コントローラーの視点感度
    padInvertY: false,
    touchUI: 'auto',       // auto / on / off
    touchScale: 1,
    dayLength: 300,        // 1日の長さ（秒）
    keys: {}               // 変更したキー割り当て（action -> code）
  };

  // 既定のキー割り当て。マウスは Mouse0（左）/ Mouse1（中）/ Mouse2（右）
  CF.DEFAULT_KEYS = {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
    jump: 'Space', sprint: 'ControlLeft', descend: 'ShiftLeft',
    break: 'Mouse0', place: 'Mouse2', menu: 'Escape', inventory: 'KeyE'
  };
  CF.KEY_ACTIONS = ['forward', 'back', 'left', 'right', 'jump', 'sprint', 'descend', 'break', 'place', 'inventory', 'menu'];

  function load() {
    const s = Object.assign({}, CF.DEFAULTS, { keys: {} });
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
      for (const k in CF.DEFAULTS) {
        if (typeof saved[k] === typeof CF.DEFAULTS[k] && saved[k] !== null) s[k] = saved[k];
      }
    } catch (e) { /* 保存できない環境では既定値 */ }
    return s;
  }

  CF.settings = load();

  CF.saveSettings = function () {
    try { localStorage.setItem(KEY, JSON.stringify(CF.settings)); } catch (e) { /* 無視 */ }
  };

  CF.resetSettings = function () {
    const lang = CF.settings.lang;
    CF.settings = Object.assign({}, CF.DEFAULTS, { lang: lang, keys: {} });
    CF.saveSettings();
  };
})();
