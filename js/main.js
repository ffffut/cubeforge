// 起動、チャンクの流し読み、保存と読み込み、メインループ
(function () {
  const CF = window.CF;
  const CS = CF.CS;
  // ワールドごとの保存先（ワールド一覧は worlds.js が管理）
  CF.worldKey = function () { return CF.worldId ? 'cubeforge.w.' + CF.worldId : null; };

  CF.isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  CF.phase = 0.3;   // 朝から始める（0 = 真夜中、0.5 = 正午）
  CF.target = null;

  // ---------- インベントリ（サバイバルのみ。壊すと入り、置くと減る） ----------
  CF.inv = {};
  CF.addItem = function (id) {
    if (!id) return;
    const had = CF.inv[id] > 0;
    CF.inv[id] = (CF.inv[id] || 0) + 1;
    // 初めて拾ったものは、空いているホットバー枠に入れる
    if (!had && CF.settings.mode === 'survival' && CF.HOTBAR.indexOf(id) < 0) {
      const e = CF.HOTBAR.indexOf(0);
      if (e >= 0) CF.HOTBAR[e] = id;
    }
    if (CF.settings.mode === 'survival') CF.refreshHotbar();
    CF.updateBlockName();
  };

  // 最初のホットバー：クリエイティブは初期の並び、サバイバルは空
  CF.applyStartHotbar = function () {
    const creative = CF.settings.mode === 'creative';
    for (let i = 0; i < CF.HOTBAR.length; i++) CF.HOTBAR[i] = creative ? CF.DEFAULT_HOTBAR[i] : 0;
    if (CF.refreshHotbar) CF.refreshHotbar();
  };
  CF.takeItem = function (id) {
    CF.inv[id] = Math.max(0, (CF.inv[id] || 0) - 1);
    // 持ち物が 0 になると、スロットから消える（buildHotbar で空き枠にする）
    if (CF.settings.mode === 'survival') CF.refreshHotbar();
    CF.updateBlockName();
  };

  // ---------- チャンクの流し読み ----------
  let orderKey = null, order = [];
  CF.resetChunkOrder = function () { orderKey = null; };

  // プレイヤーの周りを距離順に読み込み、遠いものは解除する
  CF.updateChunks = function (px, pz, loadBudget, meshBudget) {
    const R = CF.settings.renderChunks;
    const pcx = Math.floor(px / CS), pcz = Math.floor(pz / CS);
    const key = pcx + ',' + pcz + ',' + R;
    if (key !== orderKey) {
      orderKey = key;
      order = [];
      for (let dz = -(R + 1); dz <= R + 1; dz++) for (let dx = -(R + 1); dx <= R + 1; dx++) {
        order.push({ cx: pcx + dx, cz: pcz + dz, d: dx * dx + dz * dz, ring: Math.max(Math.abs(dx), Math.abs(dz)) });
      }
      order.sort(function (a, b) { return a.d - b.d; });
    }

    let loads = 0;
    for (let i = 0; i < order.length; i++) {
      const o = order[i];
      if (CF.chunks.has(CF.key(o.cx, o.cz))) continue;
      if (o.ring <= 1 || loads < loadBudget) { CF.loadChunk(o.cx, o.cz); loads++; }
    }

    const drop = [];
    CF.chunks.forEach(function (c) {
      if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cz - pcz)) > R + 3) drop.push(c);
    });
    drop.forEach(function (c) { CF.unloadChunk(c); });

    let meshed = 0;
    for (let i = 0; i < order.length && meshed < meshBudget; i++) {
      const o = order[i];
      if (o.ring > R) continue;
      const c = CF.chunks.get(CF.key(o.cx, o.cz));
      if (c && c.dirty && CF.meshChunk(c)) meshed++;
    }
  };

  // ---------- ワールドの初期化 ----------
  CF.clearWorld = function () {
    CF.chunks.forEach(function (c) { CF.disposeChunkMesh(c); });
    CF.chunks.clear();
    CF.edits = new Map();
    CF.resetChunkOrder();
    if (CF.clearMobs) CF.clearMobs();
  };

  CF.newWorld = function () {
    CF.SEED = (Math.random() * 1e9) | 0;
    CF.inv = {};
    CF.clearDrops(); CF.clearSplash();
    CF.applyStartHotbar();
    CF.clearWorld();
    CF.respawn();
    CF.updateChunks(CF.player.x, CF.player.z, 40, 0);
    CF.message(CF.t('msg.newWorld'));
  };

  // ---------- 保存（種・モード・プレイヤー・変更したチャンクだけ。連長圧縮） ----------
  function rleEncode(arr) {
    const out = [];
    let i = 0;
    const n = arr.length;
    while (i < n) {
      const v = arr[i];
      let k = 1;
      while (i + k < n && arr[i + k] === v && k < 255) k++;
      out.push(v, k);
      i += k;
    }
    let s = '';
    for (let j = 0; j < out.length; j += 8192) s += String.fromCharCode.apply(null, out.slice(j, j + 8192));
    return btoa(s);
  }

  function rleDecode(b64, len) {
    const bin = atob(b64);
    const out = new Uint8Array(len);
    let o = 0;
    for (let i = 0; i + 1 < bin.length; i += 2) {
      const v = bin.charCodeAt(i), k = bin.charCodeAt(i + 1);
      out.fill(v, o, o + k);
      o += k;
    }
    if (o !== len) throw new Error('size');
    return out;
  }

  CF.saveWorld = function () {
    const key = CF.worldKey();
    if (!key) return;
    try {
      const edits = {};
      CF.edits.forEach(function (data, k) { edits[k] = rleEncode(data); });
      CF.chunks.forEach(function (c) { if (c.modified) edits[CF.key(c.cx, c.cz)] = rleEncode(c.data); });
      const p = CF.player;
      localStorage.setItem(key, JSON.stringify({
        v: 3,
        seed: CF.SEED,
        mode: CF.settings.mode,
        hp: p.hp,
        inv: CF.inv,
        hotbar: CF.HOTBAR.slice(),
        player: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch },
        edits: edits
      }));
      if (CF.touchWorld) CF.touchWorld();
      CF.message(CF.t('msg.saved'));
    } catch (e) {
      CF.message(CF.t('msg.saveFail'));
    }
  };

  // silent=true は起動時の自動読み込み（保存がなければ何もしない）
  CF.loadWorld = function (silent) {
    let d = null;
    const key = CF.worldKey();
    if (!key) return false;
    try {
      const raw = localStorage.getItem(key);
      if (raw) d = JSON.parse(raw);
    } catch (e) { d = null; }
    if (!d) {
      if (!silent) CF.message(CF.t('msg.noSave'));
      return false;
    }
    try {
      const size = CF.CS * CF.CS * CF.H;
      const edits = new Map();
      for (const k in d.edits) edits.set(k, rleDecode(d.edits[k], size));
      CF.clearWorld();
      CF.SEED = d.seed;
      CF.edits = edits;
      if (d.mode === 'survival' || d.mode === 'creative') {
        CF.settings.mode = d.mode;
        CF.saveSettings();
      }
      Object.assign(CF.player, d.player, { vy: 0, onGround: false, fall: 0 });
      CF.player.hp = typeof d.hp === 'number' ? d.hp : CF.MAX_HP;
      CF.inv = (d.inv && typeof d.inv === 'object') ? d.inv : {};
      CF.clearDrops(); CF.clearSplash();
      // 古い保存（枠が8つ）は、足りない枠を空にして読む
      if (Array.isArray(d.hotbar)) {
        for (let i = 0; i < CF.HOTBAR.length; i++) CF.HOTBAR[i] = (d.hotbar[i] | 0) || 0;
      } else {
        CF.applyStartHotbar();
      }
      if (CF.refreshHotbar) CF.refreshHotbar();
      CF.updateBlockName();
      CF.updateChunks(CF.player.x, CF.player.z, 40, 0);
      CF.updateHearts();
      if (!silent) CF.message(CF.t('msg.loaded'));
      return true;
    } catch (e) {
      if (!silent) CF.message(CF.t('msg.loadFail'));
      return false;
    }
  };

  // ---------- 起動 ----------
  CF.init3D(document.getElementById('view'));
  CF.initSky();
  CF.applyI18n();
  CF.initMods();
  CF.initUI();
  CF.reloadMods();
  CF.initWorlds();

  // 起動時はスタート画面（ワールドを選ぶ）から。背景用に仮の地形を出しておく
  CF.respawn(); CF.applyStartHotbar();
  CF.updateChunks(CF.player.x, CF.player.z, 40, 0);
  CF.showTitle();

  // ---------- メインループ ----------
  let last = performance.now();
  let fpsFrames = 0, fpsTime = 0;
  const fpsEl = document.getElementById('fps');

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const S = CF.settings, p = CF.player, inp = CF.input, PL = CF.PLAYER;

    CF.phase = (CF.phase + dt / S.dayLength) % 1;
    CF.pollPad();
    CF.updateMove();

    const sens = 0.0022 * S.sensitivity;
    const pitchSign = S.invertY ? 1 : -1;
    p.yaw -= inp.lx * sens;
    p.pitch = Math.max(-1.5, Math.min(1.5, p.pitch + pitchSign * inp.ly * sens));
    inp.lx = 0; inp.ly = 0;

    CF.updateChunks(p.x, p.z, 4, 3);

    const cp = Math.cos(p.pitch);
    const dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
    CF.target = CF.raycast(p.x, p.y + PL.EYE, p.z, dx, dy, dz, 6);

    // モブに向けて押したら叩く（ブロックは壊さない）
    if (CF.state.playing && inp.doBreak) {
      const t = CF.target;
      const tdist = t ? Math.hypot(t.x + 0.5 - p.x, t.y + 0.5 - (p.y + PL.EYE), t.z + 0.5 - p.z) : 6;
      if (CF.mobAttack(p.x, p.y + PL.EYE, p.z, dx, dy, dz, tdist)) inp.doBreak = false;
    }

    if (CF.state.playing && CF.target) {
      if (inp.doBreak) {
        const t = CF.target, before = CF.blk(t.x, t.y, t.z);
        CF.breakTarget();
        if (CF.blk(t.x, t.y, t.z) !== before) {
          CF.sfx('break');
          // サバイバルでは、壊したブロックは地面にアイテムとして落ちる（拾うと在庫に入る）
          if (S.mode === 'survival') CF.spawnDrop(t.x, t.y, t.z, before);
        }
      }
      if (inp.doPlace) {
        const t = CF.target, px = t.x + t.nx, py = t.y + t.ny, pz = t.z + t.nz;
        const id = CF.HOTBAR[CF.state.slot];
        const before = CF.blk(px, py, pz);
        if (S.mode === 'survival' && !(CF.inv[id] > 0)) {
          CF.toast(CF.t('msg.noItem'));
        } else {
          CF.placeTarget();
          if (CF.blk(px, py, pz) !== before) {
            CF.sfx('place');
            if (S.mode === 'survival') CF.takeItem(id);
          }
        }
      }
    }
    inp.doBreak = false; inp.doPlace = false;

    CF.step(dt, CF.state.playing);
    inp.jump = false;

    CF.camera.position.set(p.x, p.y + PL.EYE, p.z);
    CF.camera.rotation.set(p.pitch, p.yaw, 0);

    if (CF.target && CF.state.playing) {
      CF.highlight.visible = true;
      CF.highlight.position.set(CF.target.x + 0.5, CF.target.y + 0.5, CF.target.z + 0.5);
    } else {
      CF.highlight.visible = false;
    }

    CF.updateDrops(dt, p.x, p.y, p.z);
    CF.updateMobs(dt);
    CF.updateSplash(dt);
    CF.updateSky(CF.phase, dt, p.x, p.z);
    CF.updateInfo(CF.phase);
    CF.drawOverlays(now, { x: p.x, y: p.y, z: p.z, yaw: p.yaw });

    fpsFrames++; fpsTime += dt;
    if (fpsTime >= 0.5) {
      fpsEl.textContent = Math.round(fpsFrames / fpsTime) + ' FPS';
      fpsFrames = 0; fpsTime = 0;
    }

    CF.renderer.render(CF.scene, CF.camera);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
