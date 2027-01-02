// MOD：.js / .ts（TypeScript）/ .json / .xml に対応。すべて最終的にJavaScriptとして実行する
(function () {
  const CF = window.CF;
  const KEY = 'cubeforge.mods', MAPKEY = 'cubeforge.blockmap', SETKEY = 'cubeforge.modsettings';

  // MODが作る設定（true/false）。値は「MODの id:キー」ごとに保存する
  CF.modToggles = [];
  CF.modValues = {};
  CF.setModToggle = function (item, v) {
    item.value = !!v;
    CF.modValues[item.key] = item.value;
    writeJSON(SETKEY, CF.modValues);
    if (item.onChange) { try { item.onChange(item.value); } catch (e) { CF.toast(String(e && e.message || e)); } }
  };
  const DEFAULT_HOTBAR = CF.HOTBAR.slice();
  const TS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/typescript/5.4.5/typescript.min.js';

  CF.customBlocks = [];
  CF.handlers = {};
  CF.modList = [];
  CF.blockMap = {};

  CF.emit = function (ev) {
    const list = CF.handlers[ev];
    if (!list) return;
    const args = Array.prototype.slice.call(arguments, 1);
    list.forEach(function (fn) {
      try { fn.apply(null, args); } catch (e) { console.error(e); }
    });
  };

  function readJSON(k, fb) {
    try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fb : v; } catch (e) { return fb; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  CF.saveMods = function () {
    writeJSON(KEY, CF.modList.map(function (m) {
      return { id: m.id, name: m.name, type: m.type, src: m.src, js: m.type === 'cfmc' ? '' : m.js, enabled: m.enabled };
    }));
  };

  function nextBlockId() {
    let max = CF.BUILTIN.length - 1;
    for (const k in CF.blockMap) if (CF.blockMap[k] > max) max = CF.blockMap[k];
    return max + 1;
  }

  function makeApi(m) {
    return {
      name: m.name,
      t: function (k, v) { return CF.t(k, v); },
      registerBlock: function (opt) {
        const mk = m.id + ':' + opt.key;
        if (!CF.blockMap[mk]) {
          CF.blockMap[mk] = nextBlockId();
          writeJSON(MAPKEY, CF.blockMap);
        }
        const id = CF.blockMap[mk];
        CF.customBlocks.push({
          id: id,
          name: String(opt.name || opt.key),
          color: typeof opt.color === 'number' ? opt.color : 0xffffff
        });
        return id;
      },
      blockId: function (key) { return CF.blockMap[m.id + ':' + key]; },
      setHotbarSlot: function (i, id) {
        if (i >= 0 && i < CF.HOTBAR.length) CF.HOTBAR[i] = id;
        if (CF.refreshHotbar) CF.refreshHotbar();
      },
      // リアル表現（影・AO・テクスチャ）を有効にする。影MODはこれを呼ぶだけ
      setRealism: function (on) { CF.setRealism(!!on); },
      // 設定画面に true/false の設定を追加する。{ key, label, default, onChange(v) }。戻り値は現在の値
      addToggle: function (opt) {
        const full = m.id + ':' + String(opt.key);
        const item = {
          key: full,
          label: String(opt.label || opt.key),
          value: full in CF.modValues ? !!CF.modValues[full] : !!opt.default,
          onChange: typeof opt.onChange === 'function' ? opt.onChange : null
        };
        CF.modToggles.push(item);
        if (item.onChange) { try { item.onChange(item.value); } catch (e) { m.error = String((e && e.message) || e); } }
        return item.value;
      },
      getToggle: function (key) {
        const t = CF.modToggles.find(function (x) { return x.key === m.id + ':' + String(key); });
        return t ? t.value : false;
      },
      on: function (ev, fn) { (CF.handlers[ev] = CF.handlers[ev] || []).push(fn); },
      message: function (text) { CF.toast(String(text)); },
      getBlock: function (x, y, z) { return CF.blk(x, y, z); },
      setBlock: function (x, y, z, id) { CF.setBlock(x, y, z, id); },
      player: function () { return { x: CF.player.x, y: CF.player.y, z: CF.player.z }; },
      mode: function () { return CF.settings.mode; },
      // 地形の問い合わせ（地図MODなどで使う）
      topBlock: function (x, z, fromY) {
        const top = Math.min(CF.H - 1, Math.floor(fromY));
        for (let y = top; y >= 0; y--) {
          const b = CF.blk(x, y, z);
          if (CF.isSolid(b)) return b;
        }
        return 0;
      },
      blockColor: function (id) {
        const d = CF.blockDef(id);
        return d.id ? d.top : 0x101820;
      },
      // 画面の重ね表示（地図など）とキー操作
      ui: {
        overlay: function (name, opts) { CF.addOverlay(m.id + ':' + name, opts); return name; },
        setSize: function (name, size) { CF.setOverlaySize(m.id + ':' + name, size); },
        key: function (code, fn) { CF.modKeys[code] = fn; }
      }
    };
  }

  function runMod(m) {
    try {
      const fn = new Function('api', '"use strict";\n' + m.js);
      fn(makeApi(m));
    } catch (e) {
      m.error = String((e && e.message) || e);
      console.error(e);
    }
  }

  // 有効なMODを読み直す（追加・削除・切り替えのたびに呼ぶ）
  CF.reloadMods = function () {
    CF.customBlocks = [];
    CF.handlers = {};
    CF.modToggles = [];
    CF.modValues = readJSON(SETKEY, {});
    CF.modKeys = {};
    CF.clearOverlays();
    CF.realism = false;
    // クリエイティブは初期ホットバーに戻す。サバイバルは拾った並びを残す（MODの設定は下で入り直す）
    if (CF.settings.mode === 'creative') for (let i = 0; i < DEFAULT_HOTBAR.length; i++) CF.HOTBAR[i] = DEFAULT_HOTBAR[i];
    CF.modList.forEach(function (m) {
      m.error = null;
      if (m.enabled) runMod(m);
    });
    CF.invalidateBlocks();
    CF.setRealism(CF.realism);
    if (CF.refreshHotbar) CF.refreshHotbar();
  };

  CF.initMods = function () {
    CF.modList = readJSON(KEY, []).map(function (m) {
      return {
        id: m.id, name: String(m.name || 'mod'), type: m.type || 'js',
        src: String(m.src || ''), js: m.type === 'cfmc' ? '' : String(m.js != null ? m.js : (m.src || '')),
        enabled: m.enabled !== false, error: null
      };
    });
    CF.blockMap = readJSON(MAPKEY, {});
  };

  // ---------- TypeScript の変換（必要になったときだけ読み込む） ----------
  let tsPromise = null;
  function loadTS() {
    if (window.ts && window.ts.transpileModule) return Promise.resolve(window.ts);
    if (tsPromise) return tsPromise;
    tsPromise = new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = TS_URL;
      s.onload = function () {
        if (window.ts && window.ts.transpileModule) resolve(window.ts);
        else reject(new Error('ts'));
      };
      s.onerror = function () { tsPromise = null; reject(new Error('ts')); };
      document.head.appendChild(s);
    });
    return tsPromise;
  }

  function compileTS(src) {
    return loadTS().then(function (ts) {
      const out = ts.transpileModule(src, {
        compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.None }
      });
      return out.outputText;
    });
  }

  // ---------- JSON / XML → JavaScript ----------
  // 形式：{ "name": "...", "realism": true, "blocks": [{"key","name","color":"#rrggbb"}], "hotbar": [{"slot":7,"key":"glass"}] }
  function jsonToJS(text) {
    const d = JSON.parse(text);
    return fromModel({
      realism: !!d.realism,
      blocks: (d.blocks || []).map(function (b) {
        return { key: String(b.key), name: String(b.name || b.key), color: parseColor(b.color) };
      }),
      hotbar: (d.hotbar || []).map(function (h) { return { slot: +h.slot, key: String(h.key) }; }),
      settings: (d.settings || []).map(function (s) {
        return { key: String(s.key), label: String(s.label || s.key), default: !!s.default };
      }),
      messages: (d.messages || []).map(function (m) {
        return { event: String(m.event), key: String(m.key), text: String(m.text), when: m.when ? String(m.when) : null };
      })
    });
  }

  // 形式：<mod realism="true"><block key="glass" name="ガラス" color="#bfe9ff"/><hotbar slot="7" block="glass"/></mod>
  function xmlToJS(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('xml');
    const root = doc.documentElement;
    const blocks = [], hotbar = [], messages = [];
    Array.prototype.forEach.call(root.getElementsByTagName('block'), function (b) {
      const key = b.getAttribute('key');
      blocks.push({ key: key, name: b.getAttribute('name') || key, color: parseColor(b.getAttribute('color')) });
    });
    Array.prototype.forEach.call(root.getElementsByTagName('hotbar'), function (h) {
      hotbar.push({ slot: +h.getAttribute('slot'), key: h.getAttribute('block') });
    });
    Array.prototype.forEach.call(root.getElementsByTagName('message'), function (m) {
      messages.push({ event: m.getAttribute('event'), key: m.getAttribute('block'), text: m.textContent });
    });
    return fromModel({ realism: root.getAttribute('realism') === 'true', blocks: blocks, hotbar: hotbar, messages: messages });
  }

  function parseColor(c) {
    if (typeof c === 'number') return c;
    const s = String(c || '#ffffff').replace('#', '');
    const n = parseInt(s, 16);
    return isNaN(n) ? 0xffffff : n;
  }

  // 共通のモデルから JavaScript を作る（文字列は JSON.stringify で安全に埋め込む）
  function fromModel(model) {
    const lines = ['// generated from a declarative mod'];
    if (model.realism) lines.push('api.setRealism(true);');
    (model.settings || []).forEach(function (s) {
      lines.push('api.addToggle({ key: ' + JSON.stringify(s.key) + ', label: ' + JSON.stringify(s.label) +
                 ', default: ' + (s.default ? 'true' : 'false') + ' });');
    });
    model.blocks.forEach(function (b) {
      lines.push('api.registerBlock({ key: ' + JSON.stringify(b.key) + ', name: ' + JSON.stringify(b.name) +
                 ', color: ' + b.color + ' });');
    });
    model.hotbar.forEach(function (h) {
      lines.push('api.setHotbarSlot(' + (h.slot - 1) + ', api.blockId(' + JSON.stringify(h.key) + '));');
    });
    model.messages.forEach(function (m) {
      lines.push('api.on(' + JSON.stringify(m.event) + ', function (x, y, z, id) { if (id === api.blockId(' +
                 JSON.stringify(m.key) + ')' + (m.when ? ' && api.getToggle(' + JSON.stringify(m.when) + ')' : '') +
                 ') api.message(' + JSON.stringify(m.text) + '); });');
    });
    return lines.join('\n');
  }

  // ---------- 暗号化された MOD（.cfmc）：AES-GCM で暗号化し、base64 の文字列にする ----------
  // 見た目を文字化けさせるための暗号。ゲームが鍵を持つため、完全に隠すものではない
  const CFMC_HEAD = 'CFMC1';
  const CFMC_PASS = 'cubeforge-cfmc-v1';
  let cfmcKey = null;
  function cfmcKeyP() {
    if (!cfmcKey) {
      cfmcKey = crypto.subtle.digest('SHA-256', new TextEncoder().encode(CFMC_PASS)).then(function (h) {
        return crypto.subtle.importKey('raw', h, { name: 'AES-GCM' }, false, ['decrypt']);
      });
    }
    return cfmcKey;
  }
  function decryptCfmc(text) {
    const t = String(text).trim();
    if (t.indexOf(CFMC_HEAD) !== 0) return Promise.reject(new Error('cfmc'));
    let bytes;
    try {
      const bin = atob(t.slice(CFMC_HEAD.length).trim());
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch (e) { return Promise.reject(new Error('cfmc')); }
    const iv = bytes.slice(0, 12), ct = bytes.slice(12);
    return cfmcKeyP()
      .then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, ct); })
      .then(function (buf) { return new TextDecoder().decode(buf); })
      .catch(function () { throw new Error('cfmc'); });
  }
  // 暗号化された MOD の中身（復号した JavaScript）は、保存データに入れない。起動のたびに復号する
  CF.loadCfmcMods = function () {
    const list = CF.modList.filter(function (m) { return m.type === 'cfmc' && !m.js; });
    if (!list.length) return Promise.resolve();
    return Promise.all(list.map(function (m) {
      return decryptCfmc(m.src).then(function (code) { m.js = code; }, function () { m.error = 'cfmc'; });
    })).then(function () { CF.reloadMods(); });
  };

  // ---------- 追加 ----------
  // type: 'js' | 'ts' | 'json' | 'xml' | 'cfmc'。変換エラーは Promise の reject になる
  CF.addModSource = function (name, type, src) {
    let js;
    if (type === 'cfmc') js = decryptCfmc(src);
    else if (type === 'ts') js = compileTS(src);
    else if (type === 'json') js = Promise.resolve(jsonToJS(src));
    else if (type === 'xml') js = Promise.resolve(xmlToJS(src));
    else js = Promise.resolve(src);

    return js.then(function (code) {
      const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const m = { id: id, name: name, type: type, src: src, js: code, enabled: true, error: null };
      CF.modList.push(m);
      CF.saveMods();
      CF.reloadMods();
      return m;
    });
  };

  CF.removeMod = function (m) {
    CF.modList = CF.modList.filter(function (x) { return x !== m; });
    CF.saveMods();
    CF.reloadMods();
  };

  // ---------- サンプル ----------
  CF.SAMPLES = {
    realism: { name: 'mod.realismName', type: 'js', src: [
      '// 影MOD：リアル表現（影・陰影・テクスチャ）を有効にする。MODを外すとフラット表示に戻る。',
      'api.setRealism(true);'
    ].join('\n') },
    json: { name: 'mod.jsonName', type: 'json', src: JSON.stringify({
      name: 'Glass', blocks: [{ key: 'glass', name: 'ガラス', color: '#bfe9ff' }],
      hotbar: [{ slot: 8, key: 'glass' }],
      messages: [{ event: 'place', key: 'glass', text: 'ガラスを置きました' }]
    }, null, 2) },
    xml: { name: 'mod.xmlName', type: 'xml', src: [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<mod realism="false">',
      '  <block key="crate" name="木の箱" color="#a8753e"/>',
      '  <hotbar slot="7" block="crate"/>',
      '</mod>'
    ].join('\n') },
    map: { name: 'mod.mapName', type: 'js', src: [
      '// 地図MOD：右上にまわりの地図を表示する。Mキーで大きさを切り替える。',
      'let big = false;',
      'api.ui.overlay("map", { corner: "tr", size: 150, fps: 4, draw: drawMap });',
      'api.ui.key("KeyM", function () {',
      '  big = !big;',
      '  api.ui.setSize("map", big ? 320 : 150);',
      '});',
      'function drawMap(ctx, w, h, info) {',
      '  const radius = big ? 96 : 48;',
      '  const s = w / (radius * 2);',
      '  const step = big ? 4 : 2;',
      '  for (let py = 0; py < h; py += step) for (let px = 0; px < w; px += step) {',
      '    const wx = Math.floor(info.x + (px - w / 2) / s);',
      '    const wz = Math.floor(info.z + (py - h / 2) / s);',
      '    const id = api.topBlock(wx, wz, Math.floor(info.y) + 6);',
      '    const c = id ? api.blockColor(id) : 0x101820;',
      '    ctx.fillStyle = "#" + c.toString(16).padStart(6, "0");',
      '    ctx.fillRect(px, py, step, step);',
      '  }',
      '  const cx = w / 2, cy = h / 2, dx = -Math.sin(info.yaw), dy = -Math.cos(info.yaw);',
      '  ctx.fillStyle = "#ffffff";',
      '  ctx.beginPath();',
      '  ctx.moveTo(cx + dx * 9, cy + dy * 9);',
      '  ctx.lineTo(cx - dx * 5 + dy * 5, cy - dy * 5 - dx * 5);',
      '  ctx.lineTo(cx - dx * 5 - dy * 5, cy - dy * 5 + dx * 5);',
      '  ctx.closePath();',
      '  ctx.fill();',
      '}'
    ].join('\n') },
    ts: { name: 'mod.tsName', type: 'ts', src: [
      '// TypeScript sample: a lantern block with a break message.',
      'interface BlockOption { key: string; name: string; color: number; }',
      'const opt: BlockOption = { key: "lantern", name: "ランタン", color: 0xffd27a };',
      'const lantern: number = api.registerBlock(opt);',
      'api.setHotbarSlot(6, lantern);',
      'api.on("break", (x: number, y: number, z: number, id: number): void => {',
      '  if (id === lantern) api.message("ランタンが壊れました");',
      '});'
    ].join('\n') }
  };

  // ---------- 画面の重ね表示（地図など） ----------
  CF.overlays = [];
  const CORNER = { tl: 'top:12px;left:12px', tr: 'top:12px;right:12px', bl: 'bottom:150px;left:12px', br: 'bottom:150px;right:12px' };

  CF.clearOverlays = function () {
    CF.overlays.forEach(function (o) { o.canvas.remove(); });
    CF.overlays = [];
  };

  CF.addOverlay = function (id, opts) {
    const size = opts.size || 150;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    c.className = 'ovl';
    c.style.cssText = CORNER[opts.corner || 'tr'] + ';width:' + size + 'px;height:' + size + 'px';
    c.hidden = true;
    document.getElementById('overlays').appendChild(c);
    const o = { id: id, canvas: c, ctx: c.getContext('2d'), draw: opts.draw, fps: opts.fps || 4, last: 0 };
    CF.overlays.push(o);
    return o;
  };

  CF.setOverlaySize = function (id, size) {
    CF.overlays.forEach(function (o) {
      if (o.id !== id) return;
      o.canvas.width = size; o.canvas.height = size;
      o.canvas.style.width = size + 'px'; o.canvas.style.height = size + 'px';
    });
  };

  // 毎フレーム呼ぶ。描画は fps に合わせて間引く
  CF.drawOverlays = function (now, info) {
    CF.overlays.forEach(function (o) {
      o.canvas.hidden = !CF.state.playing;
      if (!CF.state.playing || now - o.last < 1000 / o.fps) return;
      o.last = now;
      try { o.draw(o.ctx, o.canvas.width, o.canvas.height, info); } catch (e) { console.error(e); }
    });
  };

  CF.addSample = function (key) {
    const s = CF.SAMPLES[key];
    return CF.addModSource(CF.t(s.name), s.type, s.src);
  };
})();
