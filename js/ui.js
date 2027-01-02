// UI：ホットバー、体力、メニュー、設定、操作設定、MOD管理、トースト、タッチ表示
(function () {
  const CF = window.CF;
  const $ = id => document.getElementById(id);
  const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const btn = (label, cls, fn) => {
    const b = el('button', cls); b.textContent = label;
    if (fn) b.addEventListener('click', fn);
    return b;
  };

  CF.state = { playing: false, locked: false, slot: 0 };
  let slotEls = [];
  let toastTimer = null;

  CF.message = function (text) { $('msg').textContent = text; };
  CF.toast = function (text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  };

  function labelOf(x) { return x.indexOf('set.') === 0 ? CF.t(x) : x; }

  // ---------- ホットバー ----------
  CF.buildHotbar = function () {
    const hb = $('hotbar');
    hb.innerHTML = '';
    slotEls = CF.HOTBAR.map(function (id, i) {
      // サバイバルでは、持ち物が 0 になったアイテムはスロットから消す（表示も出さない）
      if (CF.settings.mode === 'survival' && id && !(CF.inv[id] > 0)) { CF.HOTBAR[i] = 0; id = 0; }
      const d = el('div', 'slot');
      const hex = id ? CF.blockDef(id).top.toString(16).padStart(6, '0') : '';
      const cnt = (id && CF.settings.mode === 'survival') ? '<span class="scnt">×' + (CF.inv[id] || 0) + '</span>' : '';
      d.innerHTML = '<b>' + (i + 1) + '</b><div class="swatch' + (id ? '' : ' none') + '"' +
        (id ? ' style="background:#' + hex + '"' : '') + '></div>' + cnt;
      // タップ（スマホ）やクリックで枠を選ぶ
      d.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); CF.selectSlot(i); });
      hb.appendChild(d);
      return d;
    });
    CF.selectSlot(CF.state.slot);
  };
  CF.refreshHotbar = CF.buildHotbar;

  CF.selectSlot = function (i) {
    const n = CF.HOTBAR.length;
    CF.state.slot = ((i % n) + n) % n;
    slotEls.forEach(function (s, k) { s.classList.toggle('on', k === CF.state.slot); });
    CF.updateBlockName();
  };

  // 選択中のブロック名。サバイバルでは在庫数も出す
  CF.updateBlockName = function () {
    const id = CF.HOTBAR[CF.state.slot];
    if (!id) { $('blockname').textContent = CF.t('ui.emptySlot'); return; }
    const cnt = CF.settings.mode === 'survival' ? ' ×' + (CF.inv[id] || 0) : '';
    $('blockname').textContent = CF.blockDef(id).name + cnt;
  };

  // ---------- 体力（ハート） ----------
  CF.updateHearts = function () {
    const h = $('hearts');
    const survival = CF.settings.mode === 'survival';
    h.hidden = !survival;
    if (!survival) return;
    const hp = CF.player.hp;
    const n = CF.MAX_HP / 2;
    let s = '';
    for (let i = 0; i < n; i++) {
      const v = hp - i * 2;
      s += '<span class="heart' + (v >= 2 ? '' : (v >= 1 ? ' half' : ' empty')) + '">♥</span>';
    }
    h.innerHTML = s;
  };

  // ---------- 情報表示 ----------
  CF.updateInfo = function (phase) {
    const p = CF.player;
    const hh = Math.floor(phase * 24), mm = Math.floor((phase * 24 - hh) * 60);
    let text = 'Cubeforge · ' + CF.t('mode.' + CF.settings.mode) + '\n' +
      CF.t('info.coords') + '  ' + Math.floor(p.x) + ' / ' + Math.floor(p.y) + ' / ' + Math.floor(p.z) + '\n' +
      CF.t('info.time') + '  ' + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
    if (CF.target && CF.state.playing) {
      text += '\n' + CF.t('info.target') + '  ' + CF.blockDef(CF.blk(CF.target.x, CF.target.y, CF.target.z)).name;
    }
    $('info').textContent = text;
  };

  // ---------- 画面の切り替え ----------
  function touchVisible() {
    const m = CF.settings.touchUI;
    if (m === 'on') return true;
    if (m === 'off') return false;
    return !!CF.isTouch;
  }

  CF.updateTouchVisibility = function () {
    $('touch').hidden = !(CF.state.playing && touchVisible());
    $('touch').style.setProperty('--ts', CF.settings.touchScale);
    $('btn-down').hidden = CF.settings.mode !== 'creative';
  };

  const PANELS = ['title', 'create', 'main', 'settings', 'controls', 'mods'];
  function showPanel(which) {
    PANELS.forEach(function (p) { $('menu-' + p).hidden = p !== which; });
    if (which === 'controls') buildControls();
    if (which === 'settings') buildSettings();
  }
  CF.showPanel = showPanel;
  // 設定などから戻る先：ワールドを開いていれば一時停止メニュー、いなければスタート画面
  function homePanel() { return CF.worldId ? 'main' : 'title'; }

  CF.setPlaying = function (v) {
    CF.state.playing = v;
    $('menu').hidden = v;
    if (v) $('menu').classList.remove('title-mode');
    if (v) { $('inventory').hidden = true; CF.state.inv = false; }
    $('crosshair').hidden = !v || (!CF.state.locked && !CF.isTouch);
    CF.updateTouchVisibility();
    if (!v) {
      for (const k in CF.keys) CF.keys[k] = false;
      CF.input.jump = CF.input.doBreak = CF.input.doPlace = false;
    }
  };

  CF.openMenu = function () {
    if (document.pointerLockElement) document.exitPointerLock();
    CF.setPlaying(false);
    showPanel('main');
    $('menu').hidden = false;
  };

  // ---------- 設定 ----------
  const DEF = [
    { key: 'lang', label: 'set.lang', type: 'select', apply: 'lang',
      options: () => [['auto', 'set.langAuto'], ['ja', '日本語'], ['en', 'English'], ['zh', '中文'], ['ko', '한국어'], ['es', 'Español']] },
    { key: 'mode', label: 'set.mode', type: 'select', apply: 'mode',
      options: () => [['survival', 'mode.survival'], ['creative', 'mode.creative']] },
    { g: 'grp.render' },
    { key: 'renderChunks', label: 'set.renderChunks', type: 'range', min: 2, max: 8, step: 1, unit: 'unit.chunk', apply: 'fog' },
    { key: 'shadows', label: 'set.shadows', type: 'select', apply: 'shadows',
      options: () => [['off', 'set.shadowsOff'], ['low', 'set.shadowsLow'], ['high', 'set.shadowsHigh']] },
    { key: 'ao', label: 'set.ao', type: 'toggle', apply: 'mesh' },
    { key: 'texture', label: 'set.texture', type: 'toggle', apply: 'mesh' },
    { key: 'stars', label: 'set.stars', type: 'toggle', apply: 'none' },
    { key: 'clouds', label: 'set.clouds', type: 'toggle', apply: 'none' },
    { key: 'fov', label: 'set.fov', type: 'range', min: 50, max: 100, step: 1, unit: 'unit.deg', apply: 'fov' },
    { key: 'showFps', label: 'set.fps', type: 'toggle', apply: 'fps' },
    { g: 'grp.control' },
    { key: 'sensitivity', label: 'set.sens', type: 'range', min: 0.3, max: 3, step: 0.1, unit: 'unit.times', dec: 1, apply: 'none' },
    { key: 'invertY', label: 'set.invertY', type: 'toggle', apply: 'none' },
    { key: 'padSens', label: 'set.padSens', type: 'range', min: 0.3, max: 3, step: 0.1, unit: 'unit.times', dec: 1, apply: 'none' },
    { key: 'padInvertY', label: 'set.padInvert', type: 'toggle', apply: 'none' },
    { key: 'touchUI', label: 'set.touchUI', type: 'select', apply: 'touch',
      options: () => [['auto', 'set.touchAuto'], ['on', 'set.touchOn'], ['off', 'set.touchOff']] },
    { key: 'touchScale', label: 'set.touchScale', type: 'range', min: 0.8, max: 1.6, step: 0.1, unit: 'unit.times', dec: 1, apply: 'touch' },
    { g: 'grp.time' },
    { key: 'dayLength', label: 'set.dayLength', type: 'range', min: 60, max: 600, step: 30, unit: 'unit.sec', apply: 'none' },
    { g: 'grp.sound' },
    { key: 'sound', label: 'set.sound', type: 'toggle', apply: 'sound' },
    { key: 'volume', label: 'set.volume', type: 'range', min: 0, max: 1, step: 0.05, unit: '', dec: 2, apply: 'sound' }
  ];

  function applySetting(kind) {
    if (kind === 'fog') CF.applyFog();
    else if (kind === 'shadows') CF.applyShadows();
    else if (kind === 'mesh') { CF.applyMaterials(); CF.rebuildAll(); }
    else if (kind === 'fov') CF.applyFov();
    else if (kind === 'fps') $('fps').hidden = !CF.settings.showFps;
    else if (kind === 'touch') CF.updateTouchVisibility();
    else if (kind === 'sound') { CF.updateVolume(); if (CF.settings.sound) CF.unlockAudio(); }
    else if (kind === 'mode') { CF.applyStartHotbar(); CF.updateTouchVisibility(); CF.updateHearts(); CF.player.vy = 0; }
    else if (kind === 'lang') { CF.applyI18n(); CF.invalidateBlocks(); CF.refreshAllUI(); }
  }

  function buildSettings() {
    const list = $('settings-list');
    list.innerHTML = '';
    DEF.forEach(function (d) {
      if (d.g) {
        const g = el('div', 'group');
        g.textContent = CF.t(d.g);
        list.appendChild(g);
        return;
      }
      const row = el('div', 'row');
      const label = el('span');
      label.textContent = CF.t(d.label);
      row.appendChild(label);

      const ctl = el('div', 'ctl');
      const cur = CF.settings[d.key];

      if (d.type === 'range') {
        const input = el('input');
        input.type = 'range';
        input.min = d.min; input.max = d.max; input.step = d.step;
        input.value = cur;
        const out = el('output');
        const fmt = function (v) {
          const u = d.unit ? CF.t(d.unit) : '';
          const sep = (d.unit === 'unit.deg' || d.unit === 'unit.times') ? '' : ' ';
          return Number(v).toFixed(d.dec || 0) + (u ? sep + u : '');
        };
        out.textContent = fmt(cur);
        input.addEventListener('input', function () {
          const v = Number(input.value);
          out.textContent = fmt(v);
          CF.settings[d.key] = v;
          CF.saveSettings();
          applySetting(d.apply);
        });
        ctl.appendChild(input);
        ctl.appendChild(out);
      } else if (d.type === 'select') {
        const sel = el('select');
        d.options().forEach(function (o) {
          const opt = el('option');
          opt.value = o[0];
          opt.textContent = labelOf(o[1]);
          if (o[0] === cur) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', function () {
          CF.settings[d.key] = sel.value;
          CF.saveSettings();
          applySetting(d.apply);
        });
        ctl.appendChild(sel);
      } else if (d.type === 'toggle') {
        const b = el('button', 'toggle');
        b.setAttribute('aria-pressed', String(!!cur));
        b.textContent = cur ? CF.t('set.on') : CF.t('set.off');
        b.addEventListener('click', function () {
          const v = !CF.settings[d.key];
          CF.settings[d.key] = v;
          b.setAttribute('aria-pressed', String(v));
          b.textContent = v ? CF.t('set.on') : CF.t('set.off');
          CF.saveSettings();
          applySetting(d.apply);
        });
        ctl.appendChild(b);
      }
      row.appendChild(ctl);
      list.appendChild(row);
    });

    // MODが作った設定（true/false）
    if (CF.modToggles.length) {
      const mg = el('div', 'group');
      mg.textContent = CF.t('grp.mods');
      list.appendChild(mg);
      CF.modToggles.forEach(function (item) {
        const row = el('div', 'row');
        const label = el('span'); label.textContent = item.label;
        const ctl = el('div', 'ctl');
        const b = el('button', 'toggle');
        const paint = function () {
          b.setAttribute('aria-pressed', String(item.value));
          b.textContent = item.value ? CF.t('set.on') : CF.t('set.off');
        };
        paint();
        b.addEventListener('click', function () { CF.setModToggle(item, !item.value); paint(); });
        ctl.appendChild(b);
        row.appendChild(label); row.appendChild(ctl);
        list.appendChild(row);
      });
    }

    // リアル表現の状態（MODで決まるので読み取り専用）
    const rs = el('div', 'row');
    const rl = el('span'); rl.textContent = CF.t('ui.realismStatus');
    const rv = el('span', 'status'); rv.textContent = CF.realism ? CF.t('ui.realismOn') : CF.t('ui.realismOff');
    rs.appendChild(rl); rs.appendChild(rv);
    list.appendChild(rs);
  }

  // ---------- 操作設定（キーボード割り当て・コントローラーの説明） ----------
  function keyName(code) {
    const names = { Mouse0: 'Mouse L', Mouse1: 'Mouse M', Mouse2: 'Mouse R', Space: 'Space', ShiftLeft: 'Shift L',
      ShiftRight: 'Shift R', ControlLeft: 'Ctrl L', ControlRight: 'Ctrl R', Escape: 'Esc', AltLeft: 'Alt L' };
    if (names[code]) return names[code];
    if (code.indexOf('Key') === 0) return code.slice(3);
    if (code.indexOf('Digit') === 0) return code.slice(5);
    return code;
  }

  function buildControls() {
    const list = $('controls-list');
    list.innerHTML = '';
    CF.KEY_ACTIONS.forEach(function (a) {
      const row = el('div', 'row');
      const label = el('span'); label.textContent = CF.t('key.' + a);
      const b = el('button', 'keybtn');
      b.textContent = keyName(CF.keymap[a]);
      b.addEventListener('click', function () {
        b.textContent = CF.t('ui.pressKey');
        CF.rebinding = function (code) {
          CF.rebinding = null;
          if (code) {
            // 同じキーが別の操作にあれば入れ替える
            for (const other in CF.keymap) {
              if (other !== a && CF.keymap[other] === code) CF.keymap[other] = CF.keymap[a];
            }
            CF.keymap[a] = code;
            CF.settings.keys = Object.assign({}, CF.keymap);
            CF.saveSettings();
          }
          buildControls();
        };
      });
      row.appendChild(label); row.appendChild(b);
      list.appendChild(row);
    });

    $('pad-map').textContent = CF.t('ui.padMap');
  }

  // ---------- MOD ----------
  function buildMods() {
    const list = $('mods-list');
    list.innerHTML = '';
    if (!CF.modList.length) {
      const p = el('p', 'lead');
      p.textContent = CF.t('ui.modNone');
      list.appendChild(p);
      return;
    }
    CF.modList.forEach(function (m) {
      const row = el('div', 'modrow');
      const info = el('div');
      const name = el('span');
      name.textContent = m.name + '  [' + m.type.toUpperCase() + ']';
      const sub = el('small');
      if (m.error) {
        sub.className = 'bad';
        sub.textContent = CF.t('ui.modErr') + ': ' + m.error;
      } else {
        sub.textContent = m.enabled ? CF.t('ui.modOn') : CF.t('ui.modOff');
      }
      info.appendChild(name);
      info.appendChild(sub);

      const ctl = el('div', 'ctl');
      const tg = btn(m.enabled ? CF.t('ui.modOn') : CF.t('ui.modOff'), 'toggle', function () {
        m.enabled = !m.enabled;
        CF.saveMods();
        CF.reloadMods();
        buildMods();
      });
      tg.setAttribute('aria-pressed', String(m.enabled));
      const del = btn(CF.t('ui.modDel'), '', function () {
        CF.removeMod(m);
        buildMods();
      });
      ctl.appendChild(tg);
      ctl.appendChild(del);

      row.appendChild(info);
      row.appendChild(ctl);
      list.appendChild(row);
    });
  }

  function addFromFile(name, type, src) {
    CF.toast(type === 'ts' ? CF.t('ui.tsLoading') : CF.t('ui.modOk'));
    return CF.addModSource(name, type, src).then(function (m) {
      buildMods();
      CF.toast(m.error ? CF.t('ui.modErr') : CF.t('ui.modOk'));
    }).catch(function (e) {
      const msg = (e && e.message === 'ts') ? CF.t('ui.tsFail') : CF.t('ui.modBad');
      CF.toast(msg);
      CF.message(msg);
    });
  }

  function typeOf(filename) {
    const f = filename.toLowerCase();
    if (f.endsWith('.ts')) return 'ts';
    if (f.endsWith('.json')) return 'json';
    if (f.endsWith('.xml')) return 'xml';
    return 'js';
  }

  // ---------- インベントリ ----------
  // 所持できるブロック：組み込みと MOD のブロック
  CF.allItems = function () {
    const out = [];
    for (let id = 1; id < CF.BUILTIN.length; id++) out.push(id);
    CF.customBlocks.forEach(function (c) { out.push(c.id); });
    return out;
  };

  CF.resumePlay = function () {
    if (CF.isTouch) { CF.setPlaying(true); return; }
    const canvas = $('view');
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.catch) p.catch(function () { CF.setPlaying(true); });
    else if (!p) CF.setPlaying(true);
  };

  CF.toggleInventory = function () {
    if (CF.state.inv) { CF.craftReturn(); CF.resumePlay(); }
    else if (CF.state.playing) CF.openInventory();
  };

  CF.openInventory = function () {
    if (document.pointerLockElement) document.exitPointerLock();
    CF.setPlaying(false);
    CF.state.inv = true;
    $('menu').hidden = true;
    $('inventory').hidden = false;
    invPage = 0;
    buildInventory();
  };

  // ---------- 持ち物画面（マイクラ風：持ち物 9×3・下段のホットバー 9・2×2 のクラフト） ----------
  // クラフトのレシピ：inputs / output は [ブロックID, 個数] の組。材料は並びに関係なく、数が合えば作れる
  const RECIPES = [
    { inputs: [[5, 1]], output: [10, 4] },   // 原木 → 板材 ×4
    { inputs: [[4, 4]], output: [12, 1] },   // 砂 ×4 → ガラス
    { inputs: [[3, 4]], output: [13, 4] }    // 石 ×4 → 石レンガ ×4
  ];
  const INV_PER_PAGE = 27;
  const CRAFT_SLOTS = 4;
  let invPage = 0;
  let invMode = 'hot';                          // 'hot'：ホットバーへ入れる ／ 'craft'：クラフトへ入れる
  const craftGrid = [null, null, null, null];   // { id, n } か null

  function recipeText(list) {
    return list.map(function (p) { return CF.blockDef(p[0]).name + ' ×' + p[1]; }).join(' + ');
  }

  function swatchOf(d) {
    const sw = el('span', 'swatch');
    sw.style.background = '#' + d.top.toString(16).padStart(6, '0');
    return sw;
  }

  // 今のクラフト枠で作れるレシピ（材料の種類と数が完全に一致するもの）
  function matchRecipe() {
    const c = {};
    let total = 0;
    craftGrid.forEach(function (s) { if (s) { c[s.id] = (c[s.id] || 0) + s.n; total += s.n; } });
    if (total === 0) return null;
    for (let k = 0; k < RECIPES.length; k++) {
      const r = RECIPES[k];
      const need = r.inputs.reduce(function (a, p) { return a + p[1]; }, 0);
      if (need !== total) continue;
      if (r.inputs.every(function (p) { return (c[p[0]] || 0) === p[1]; })) return r;
    }
    return null;
  }

  function refreshInventoryViews() {
    CF.refreshHotbar();
    CF.updateBlockName();
    buildInventory();
  }

  // 持ち物から 1 つ、クラフト枠へ
  function craftAdd(id) {
    if (CF.settings.mode !== 'survival') { CF.toast(CF.t('msg.craftCreative')); return; }
    if (!(CF.inv[id] > 0)) { CF.toast(CF.t('msg.noItem')); return; }
    let i = -1;
    for (let k = 0; k < CRAFT_SLOTS; k++) if (craftGrid[k] && craftGrid[k].id === id) { i = k; break; }
    if (i < 0) for (let k = 0; k < CRAFT_SLOTS; k++) if (!craftGrid[k]) { i = k; break; }
    if (i < 0) { CF.toast(CF.t('msg.craftFull')); return; }
    CF.inv[id] -= 1;
    craftGrid[i] = craftGrid[i] ? { id: id, n: craftGrid[i].n + 1 } : { id: id, n: 1 };
    refreshInventoryViews();
  }

  // クラフト枠から 1 つ、持ち物へ戻す
  function craftRemove(i) {
    const s = craftGrid[i];
    if (!s) return;
    CF.inv[s.id] = (CF.inv[s.id] || 0) + 1;
    craftGrid[i] = s.n > 1 ? { id: s.id, n: s.n - 1 } : null;
    refreshInventoryViews();
  }

  // 持ち物画面を閉じるとき：クラフト枠の物は持ち物へ戻す
  CF.craftReturn = function () {
    craftGrid.forEach(function (s, i) {
      if (s) { CF.inv[s.id] = (CF.inv[s.id] || 0) + s.n; craftGrid[i] = null; }
    });
  };

  // 出力をタップ：材料を使って作る（作った物は持ち物へ）
  function craftOutput() {
    const r = matchRecipe();
    if (!r) return;
    for (let k = 0; k < CRAFT_SLOTS; k++) craftGrid[k] = null;
    CF.inv[r.output[0]] = (CF.inv[r.output[0]] || 0) + r.output[1];
    CF.toast(CF.t('msg.crafted'));
    refreshInventoryViews();
  }

  function buildRecipes() {
    const box = $('inv-recipes');
    box.innerHTML = '';
    const h = el('div', 'group');
    h.textContent = CF.t('ui.recipes');
    box.appendChild(h);
    RECIPES.forEach(function (r) {
      const line = el('div', 'recipe-line');
      line.textContent = recipeText(r.inputs) + ' → ' + recipeText([r.output]);
      box.appendChild(line);
    });
    const hint = el('div', 'recipe-line');
    hint.textContent = CF.t('inv.craftHint');
    box.appendChild(hint);
  }

  // 持ち物のマスを押したとき：クラフトモードならクラフト枠へ、そうでなければ選んでいるホットバー枠へ
  function onMainClick(id) {
    if (invMode === 'craft') { craftAdd(id); return; }
    const survival = CF.settings.mode === 'survival';
    if (survival && !(CF.inv[id] > 0)) { CF.toast(CF.t('msg.noItem')); return; }
    CF.HOTBAR[CF.state.slot] = id;
    CF.refreshHotbar();
    buildInventory();
  }

  function buildInventory() {
    const survival = CF.settings.mode === 'survival';
    buildRecipes();

    // 持ち物：9 列 × 3 行（1ページ27マス。多いときは前後のページへ）
    const grid = $('inv-grid');
    grid.innerHTML = '';
    const all = CF.allItems();
    const pages = Math.max(1, Math.ceil(all.length / INV_PER_PAGE));
    invPage = Math.min(Math.max(0, invPage), pages - 1);
    const shown = all.slice(invPage * INV_PER_PAGE, invPage * INV_PER_PAGE + INV_PER_PAGE);
    for (let k = 0; k < INV_PER_PAGE; k++) {
      const id = shown[k];
      const b = el('button', 'iv-slot' + (id ? '' : ' none'));
      if (id) {
        const d = CF.blockDef(id);
        const have = CF.inv[id] || 0;
        b.title = d.name;
        if (survival && have <= 0) b.classList.add('empty');
        b.appendChild(swatchOf(d));
        const cn = el('span', 'scnt');
        cn.textContent = survival ? '×' + have : '∞';
        b.appendChild(cn);
        b.addEventListener('click', function () { onMainClick(id); });
      }
      grid.appendChild(b);
    }
    $('inv-page').textContent = (invPage + 1) + ' / ' + pages;
    $('b-inv-prev').disabled = invPage <= 0;
    $('b-inv-next').disabled = invPage >= pages - 1;
    $('inv-nav').hidden = pages <= 1;

    // 持ち物の入れ先の切り替え
    $('m-hot').classList.toggle('on', invMode === 'hot');
    $('m-craft').classList.toggle('on', invMode === 'craft');

    // クラフト 2×2 と出力
    const cg = $('craft-grid');
    cg.innerHTML = '';
    craftGrid.forEach(function (s, i) {
      const b = el('button', 'iv-slot' + (s ? '' : ' none'));
      if (s) {
        b.title = CF.blockDef(s.id).name;
        b.appendChild(swatchOf(CF.blockDef(s.id)));
        const cn = el('span', 'scnt');
        cn.textContent = '×' + s.n;
        b.appendChild(cn);
      }
      b.addEventListener('click', function () { craftRemove(i); });
      cg.appendChild(b);
    });
    const r = matchRecipe();
    const out = $('craft-out');
    out.innerHTML = '';
    const ob = el('button', 'iv-slot' + (r ? '' : ' none'));
    if (r) {
      ob.title = CF.blockDef(r.output[0]).name;
      ob.appendChild(swatchOf(CF.blockDef(r.output[0])));
      const cn = el('span', 'scnt');
      cn.textContent = '×' + r.output[1];
      ob.appendChild(cn);
      ob.addEventListener('click', craftOutput);
    }
    out.appendChild(ob);

    // 下段：ホットバー 9 マス（押すと、その枠を選ぶ）
    const hb = $('inv-hotbar');
    hb.innerHTML = '';
    CF.HOTBAR.forEach(function (id, i) {
      const b = el('button', 'iv-slot' + (i === CF.state.slot ? ' on' : '') + (id ? '' : ' none'));
      const num = el('b', '');
      num.textContent = i + 1;
      b.appendChild(num);
      if (id) {
        b.title = CF.blockDef(id).name;
        b.appendChild(swatchOf(CF.blockDef(id)));
        if (survival) {
          const cn = el('span', 'scnt');
          cn.textContent = '×' + (CF.inv[id] || 0);
          b.appendChild(cn);
        }
      }
      b.addEventListener('click', function () { CF.selectSlot(i); buildInventory(); });
      hb.appendChild(b);
    });
  }

  // ---------- 全体の再描画（言語変更など） ----------
  CF.refreshAllUI = function () {
    CF.buildHotbar();
    buildSettings();
    buildMods();
    if (!$('menu-controls').hidden) buildControls();
    CF.applyI18n();
    CF.updateHearts();
  };

  // はじめる／遊ぶ：ポインターロックを取ってメニューを閉じる（クリックの中で呼ぶこと）
  CF.startPlay = function () {
    CF.unlockAudio();
    if (CF.isTouch) { CF.setPlaying(true); return; }
    const canvas = $('view');
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.catch) p.catch(function () { CF.setPlaying(true); });
    else if (!p) CF.setPlaying(true);
  };

  // ---------- 初期化 ----------
  CF.initUI = function () {
    CF.buildHotbar();
    buildSettings();
    buildMods();
    CF.updateHearts();
    $('fps').hidden = !CF.settings.showFps;
    CF.updateTouchVisibility();

    $('b-start').addEventListener('click', function () { CF.startPlay(); });
    $('b-settings').addEventListener('click', function () { showPanel('settings'); });
    $('b-controls').addEventListener('click', function () { showPanel('controls'); });
    $('b-mods').addEventListener('click', function () { showPanel('mods'); });
    $('b-back').addEventListener('click', function () { showPanel(homePanel()); });
    $('b-controls-back').addEventListener('click', function () { showPanel(homePanel()); });
    $('b-modback').addEventListener('click', function () { showPanel(homePanel()); });
    $('b-save').addEventListener('click', function () { CF.saveWorld(); });
    $('b-reset').addEventListener('click', function () {
      CF.resetSettings();
      buildSettings();
      $('fps').hidden = !CF.settings.showFps;
      CF.rebuildKeymap();
      CF.applyFov(); CF.applyFog(); CF.applyShadows(); CF.applyMaterials(); CF.rebuildAll();
      CF.updateVolume(); CF.updateTouchVisibility(); CF.updateHearts();
      CF.message(CF.t('msg.reset'));
    });
    $('b-keyreset').addEventListener('click', function () {
      CF.settings.keys = {};
      CF.saveSettings();
      CF.rebuildKeymap();
      buildControls();
      CF.message(CF.t('msg.keysReset'));
    });

    $('b-modadd').addEventListener('click', function () { $('mod-file').click(); });
    $('b-sample-realism').addEventListener('click', function () { sample('realism'); });
    $('b-sample-json').addEventListener('click', function () { sample('json'); });
    $('b-sample-xml').addEventListener('click', function () { sample('xml'); });
    $('b-sample-ts').addEventListener('click', function () { sample('ts'); });
    $('b-sample-map').addEventListener('click', function () { sample('map'); });
    $('b-inv-close').addEventListener('click', function () { CF.craftReturn(); CF.resumePlay(); });
    $('m-hot').addEventListener('click', function () { invMode = 'hot'; buildInventory(); });
    $('m-craft').addEventListener('click', function () { invMode = 'craft'; buildInventory(); });
    $('b-inv-prev').addEventListener('click', function () { invPage--; buildInventory(); });
    $('b-inv-next').addEventListener('click', function () { invPage++; buildInventory(); });
    function sample(key) {
      CF.addSample(key).then(function (m) {
        buildMods();
        CF.toast(m.error ? CF.t('ui.modErr') : CF.t('ui.modOk'));
      }).catch(function () {
        CF.toast(CF.t('ui.tsFail'));
      });
    }
    $('mod-file').addEventListener('change', function (e) {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const type = typeOf(f.name);
      const r = new FileReader();
      r.onload = function () {
        addFromFile(f.name.replace(/\.(js|ts|json|xml)$/i, ''), type, String(r.result));
      };
      r.readAsText(f);
    });

    document.addEventListener('pointerlockchange', function () {
      CF.state.locked = document.pointerLockElement === $('view');
      if (CF.state.locked) CF.setPlaying(true);
      else if (CF.state.playing) CF.openMenu();
    });
  };
})();
