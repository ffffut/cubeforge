// ワールドの管理：スタート画面、ワールド作成（名前・種・モード・MOD・バージョン）、切り替え、削除
// 保存先はワールドごと（cubeforge.w.<id>）。一覧は cubeforge.worlds に置く
(function () {
  const CF = window.CF;
  const LIST_KEY = 'cubeforge.worlds', PREFIX = 'cubeforge.w.', OLD_KEY = 'cubeforge.world';
  const $ = function (id) { return document.getElementById(id); };

  // このファイル内の文言（ja / en。他の言語は英語で表示）
  const WT = {
    ja: {
      'title.lead': 'ワールドを選ぶか、新しく作ってください。',
      'title.new': '新しいワールド', 'title.toTitle': 'タイトルへ',
      'title.play': '遊ぶ', 'title.del': '削除', 'title.delConfirm': 'もう一度押すと削除',
      'title.empty': 'ワールドはまだありません。「新しいワールド」から作成してください。',
      'title.modCount': 'MOD {n}個',
      'create.title': '新しいワールド', 'create.name': 'ワールド名', 'create.seed': '種（空欄でランダム。数字か文字）',
      'create.mode': 'ゲームモード', 'create.version': 'バージョン',
      'create.versionNote': '遊べるのは今のバージョン（V{v}）だけです。このワールドは作成時のバージョンを記録します。',
      'create.mods': '使うMOD（チェックしたものが有効）', 'create.noMods': 'MODはまだ入っていません（MODメニューから追加できます）',
      'create.go': '作成して遊ぶ', 'create.back': '戻る', 'create.defaultName': 'ワールド {n}',
      'msg.created': 'ワールドを作りました',
      'msg.mismatch': 'このワールドは V{from} で作られました。V{to} で開きます',
      'msg.noWorld': 'ワールドが選ばれていません',
      'modShort': 'MOD', 'sep': ' ・ ', 'createdOn': '作成 V{v}'
    },
    en: {
      'title.lead': 'Pick a world, or make a new one.',
      'title.new': 'New world', 'title.toTitle': 'Title screen',
      'title.play': 'Play', 'title.del': 'Delete', 'title.delConfirm': 'Press again to delete',
      'title.empty': 'No worlds yet. Make one with "New world".',
      'title.modCount': '{n} MOD(s)',
      'create.title': 'New world', 'create.name': 'World name', 'create.seed': 'Seed (blank for random; number or text)',
      'create.mode': 'Game mode', 'create.version': 'Version',
      'create.versionNote': 'Only the current version (V{v}) can be played. The world records the version it was made with.',
      'create.mods': 'MODs to use (checked ones are on)', 'create.noMods': 'No MODs installed yet (add them from the MOD menu)',
      'create.go': 'Create and play', 'create.back': 'Back', 'create.defaultName': 'World {n}',
      'msg.created': 'World created',
      'msg.mismatch': 'This world was made in V{from}. Opening it in V{to}.',
      'msg.noWorld': 'No world selected',
      'modShort': 'MOD', 'sep': ' · ', 'createdOn': 'Made in V{v}'
    }
  };
  function tw(key, vars) {
    const d = WT[CF.lang()] || WT.en;
    let s = d[key] !== undefined ? d[key] : WT.en[key];
    if (s === undefined) s = key;
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  }
  CF.tw = tw;

  CF.worlds = [];   // { id, name, seed, mode, version, mods:[mod id], created, played }
  CF.worldId = null;

  function readList() {
    try { const v = JSON.parse(localStorage.getItem(LIST_KEY)); return Array.isArray(v) ? v : []; } catch (e) { return []; }
  }
  function writeList() {
    try { localStorage.setItem(LIST_KEY, JSON.stringify(CF.worlds)); return true; } catch (e) { return false; }
  }
  function findRec(id) {
    for (let i = 0; i < CF.worlds.length; i++) if (CF.worlds[i].id === id) return CF.worlds[i];
    return null;
  }
  CF.findWorld = findRec;
  CF.saveWorldList = writeList;
  function newId() { return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function enabledModIds() { return CF.modList.filter(function (m) { return m.enabled; }).map(function (m) { return m.id; }); }

  // 種：空欄はランダム、数字はそのまま、文字は文字列から作る
  CF.parseSeed = function (s) {
    s = String(s || '').trim();
    if (!s) return (Math.random() * 1e9) | 0;
    if (/^-?\d+$/.test(s)) return Math.abs(parseInt(s, 10)) % 1000000000;
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
    return Math.abs(h) % 1000000000;
  };

  // 起動時：一覧を読み、旧版の単一セーブ（cubeforge.world）があれば最初のワールドへ移す
  CF.initWorlds = function () {
    CF.worlds = readList();
    let old = null;
    try { old = localStorage.getItem(OLD_KEY); } catch (e) { old = null; }
    if (old) {
      let d = null;
      try { d = JSON.parse(old); } catch (e) { d = null; }
      const id = newId();
      let ok = false;
      try { localStorage.setItem(PREFIX + id, old); localStorage.removeItem(OLD_KEY); ok = true; } catch (e) { ok = false; }
      if (ok) {
        CF.worlds.push({
          id: id, name: tw('create.defaultName', { n: CF.worlds.length + 1 }),
          seed: d && typeof d.seed === 'number' ? d.seed : CF.parseSeed(''),
          mode: d && d.mode === 'creative' ? 'creative' : 'survival',
          version: CF.VERSION, mods: enabledModIds(), created: Date.now(), played: 0
        });
        writeList();
      }
    }
    applyText();
    bindButtons();
  };

  // 新しいワールドの記録を作る（中身はまだ空）
  CF.createWorld = function (opt) {
    const rec = {
      id: newId(), name: opt.name, seed: opt.seed, mode: opt.mode,
      version: CF.VERSION, mods: opt.mods, created: Date.now(), played: Date.now()
    };
    CF.worlds.push(rec);
    writeList();
    return rec;
  };

  CF.deleteWorld = function (id) {
    CF.worlds = CF.worlds.filter(function (w) { return w.id !== id; });
    writeList();
    try { localStorage.removeItem(PREFIX + id); } catch (e) { /* 無視 */ }
    if (CF.worldId === id) CF.worldId = null;
  };

  // 保存のたびに呼ばれる（main.js の saveWorld から）。ワールドの記録（MOD・モード・最後に遊んだ時刻）を更新
  CF.touchWorld = function () {
    const rec = findRec(CF.worldId);
    if (!rec) return;
    rec.mods = enabledModIds();
    rec.mode = CF.settings.mode;
    rec.played = Date.now();
    writeList();
  };

  // ワールドに入る。保存データが無ければ新品の地形から始める
  CF.enterWorld = function (id) {
    const rec = findRec(id);
    if (!rec) return false;
    CF.worldId = id;
    CF.settings.mode = rec.mode;
    CF.saveSettings();
    // このワールドで使うMODだけを有効にする
    CF.modList.forEach(function (m) { m.enabled = rec.mods.indexOf(m.id) >= 0; m.error = null; });
    CF.reloadMods();
    if (!CF.loadWorld(true)) {
      CF.SEED = rec.seed;
      CF.resetInv();
      CF.clearDrops(); CF.clearSplash();
      CF.clearWorld();
      CF.applyStartHotbar();
      CF.respawn();
    }
    CF.updateChunks(CF.player.x, CF.player.z, 40, 0);
    CF.updateBlockName();
    CF.updateHearts();
    CF.updateTouchVisibility();
    rec.played = Date.now();
    writeList();
    if (rec.version !== CF.VERSION) CF.message(tw('msg.mismatch', { from: rec.version, to: CF.VERSION }));
    return true;
  };

  // 遊ぶ（クリックの中で呼ぶ）
  CF.playWorld = function (id) {
    if (CF.enterWorld(id)) CF.startPlay();
  };

  // ワールドから出てスタート画面へ（自動で保存する）
  CF.leaveWorld = function () {
    if (document.pointerLockElement) document.exitPointerLock();
    if (CF.worldId) { CF.saveWorld(); CF.worldId = null; }
    CF.showTitle();
  };

  function applyText() {
    document.querySelectorAll('[data-wi]').forEach(function (el) {
      el.textContent = tw(el.getAttribute('data-wi'));
    });
  }

  function btn(label, cls, onClick) {
    const b = document.createElement('button');
    if (cls) b.className = cls;
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderTitle() {
    applyText();
    const list = $('world-list');
    list.textContent = '';
    if (!CF.worlds.length) {
      const p = document.createElement('p');
      p.className = 'small';
      p.textContent = tw('title.empty');
      list.appendChild(p);
      return;
    }
    const sorted = CF.worlds.slice().sort(function (a, b) { return (b.played || 0) - (a.played || 0); });
    sorted.forEach(function (rec) {
      const row = document.createElement('div');
      row.className = 'wrow';
      const info = document.createElement('div');
      info.className = 'winfo';
      const name = document.createElement('div');
      name.className = 'wname';
      name.textContent = rec.name;
      const sub = document.createElement('div');
      sub.className = 'wsub';
      const modeLabel = CF.t(rec.mode === 'creative' ? 'mode.creative' : 'mode.survival');
      sub.textContent = [modeLabel, tw('createdOn', { v: rec.version }), tw('title.modCount', { n: rec.mods.length })].join(tw('sep'));
      info.appendChild(name);
      info.appendChild(sub);
      const del = btn(tw('title.del'), '', function () {
        if (del.getAttribute('data-armed')) { CF.deleteWorld(rec.id); renderTitle(); return; }
        del.setAttribute('data-armed', '1');
        del.textContent = tw('title.delConfirm');
      });
      row.appendChild(info);
      row.appendChild(btn(tw('title.play'), 'primary', function () { CF.playWorld(rec.id); }));
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  // 新しいワールドの画面を作り直す（前回の入力は残さない）
  function buildCreate() {
    $('create-name').value = tw('create.defaultName', { n: CF.worlds.length + 1 });
    $('create-seed').value = '';
    const modeSel = $('create-mode');
    modeSel.textContent = '';
    [['survival', 'mode.survival'], ['creative', 'mode.creative']].forEach(function (p) {
      const o = document.createElement('option');
      o.value = p[0];
      o.textContent = CF.t(p[1]);
      modeSel.appendChild(o);
    });
    modeSel.value = CF.settings.mode === 'creative' ? 'creative' : 'survival';
    // バージョンは今のもの一つだけ。旧バージョンの本体はこのアプリに入っていない
    const verSel = $('create-version');
    verSel.textContent = '';
    const vo = document.createElement('option');
    vo.value = CF.VERSION;
    vo.textContent = 'V' + CF.VERSION;
    verSel.appendChild(vo);
    $('create-version-note').textContent = tw('create.versionNote', { v: CF.VERSION });
    const box = $('create-mods');
    box.textContent = '';
    if (!CF.modList.length) {
      const p = document.createElement('p');
      p.className = 'small';
      p.textContent = tw('create.noMods');
      box.appendChild(p);
      return;
    }
    CF.modList.forEach(function (m) {
      const lab = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!m.enabled;
      cb.setAttribute('data-mod', m.id);
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(m.name));
      box.appendChild(lab);
    });
  }

  function createAndPlay() {
    const rawName = $('create-name').value.trim().slice(0, 24);
    const name = rawName || tw('create.defaultName', { n: CF.worlds.length + 1 });
    const seed = CF.parseSeed($('create-seed').value);
    const mode = $('create-mode').value === 'creative' ? 'creative' : 'survival';
    const mods = [];
    $('create-mods').querySelectorAll('input[data-mod]').forEach(function (cb) {
      if (cb.checked) mods.push(cb.getAttribute('data-mod'));
    });
    const rec = CF.createWorld({ name: name, seed: seed, mode: mode, mods: mods });
    if (CF.enterWorld(rec.id)) {
      CF.saveWorld();
      CF.message(tw('msg.created'));
      CF.startPlay();
    }
  }

  // スタート画面を表示（ゲームは止める）
  CF.showTitle = function () {
    CF.setPlaying(false);
    renderTitle();
    CF.showPanel('title');
    $('menu').hidden = false;
    $('menu').classList.add('title-mode');   // 背景の世界を少し隠す（スタート画面の見やすさ）
  };

  function bindButtons() {
    $('b-world-new').addEventListener('click', function () {
      buildCreate();
      CF.showPanel('create');
    });
    $('b-title-settings').addEventListener('click', function () { CF.showPanel('settings'); });
    $('b-title-controls').addEventListener('click', function () { CF.showPanel('controls'); });
    $('b-title-mods').addEventListener('click', function () { CF.showPanel('mods'); });
    $('b-create').addEventListener('click', createAndPlay);
    $('b-create-back').addEventListener('click', function () { CF.showPanel('title'); renderTitle(); });
    $('b-title').addEventListener('click', function () { CF.leaveWorld(); });
  }
})();
