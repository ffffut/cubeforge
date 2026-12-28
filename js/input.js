// 入力：キーボードとマウス（割り当て変更対応）、コントローラー（Gamepad API）、タッチ
(function () {
  const CF = window.CF;
  const held = {};     // code -> 押下中
  const inp = (CF.input = {
    mx: 0, mz: 0,        // 移動（-1..1）
    lx: 0, ly: 0,        // 視点の回転量（ピクセル相当、毎フレーム消費）
    jump: false,         // 押した瞬間（生存のジャンプ、UI）
    up: false,           // 押している間（創造の上昇）
    down: false,         // 押している間（創造の下降）
    sprint: false,
    doBreak: false, doPlace: false
  });
  const tk = { sx: 0, sz: 0, up: false, down: false };  // タッチ
  const pd = { mx: 0, mz: 0, lx: 0, ly: 0, sprint: false, down: false, up: false, prev: [] }; // コントローラー
  CF.keys = held;
  CF.keymap = {};
  CF.rebinding = null; // 割り当て変更中は関数が入る（code を受け取る）

  CF.rebuildKeymap = function () {
    CF.keymap = Object.assign({}, CF.DEFAULT_KEYS, CF.settings.keys || {});
  };
  CF.rebuildKeymap();

  function actionOf(code) {
    for (const a in CF.keymap) if (CF.keymap[a] === code) return a;
    return null;
  }
  function isAct(action) { return !!held[CF.keymap[action]]; }

  // ---------- キーボード ----------
  window.addEventListener('keydown', function (e) {
    if (CF.rebinding) {
      e.preventDefault();
      if (e.code !== 'Escape') CF.rebinding(e.code);
      else CF.rebinding(null);
      return;
    }
    held[e.code] = true;
    if (e.code === 'Space') e.preventDefault();
    if (e.code.indexOf('Digit') === 0) {
      const n = +e.code.slice(5);
      if (n >= 1 && n <= CF.HOTBAR.length) CF.selectSlot(n - 1);
    }
    if (e.repeat) return;
    const a = actionOf(e.code);
    if (CF.modKeys[e.code] && CF.state.playing) { CF.modKeys[e.code](); return; }
    if (a === 'jump') inp.jump = true;
    else if (a === 'break') inp.doBreak = true;
    else if (a === 'place') inp.doPlace = true;
    else if (a === 'inventory') CF.toggleInventory();
    else if (a === 'menu') {
      if (CF.state.inv) CF.resumePlay();
      else if (CF.state.playing) CF.openMenu();
    }
  });
  window.addEventListener('keyup', function (e) { held[e.code] = false; });
  window.addEventListener('blur', function () {
    for (const k in held) held[k] = false;
    tk.up = tk.down = false;
  });

  // ---------- マウス ----------
  let dragging = false;
  document.addEventListener('mousemove', function (e) {
    if (CF.state.locked || (dragging && CF.state.playing)) {
      inp.lx += e.movementX; inp.ly += e.movementY;
    }
  });
  const view = document.getElementById('view');
  view.addEventListener('mousedown', function (e) {
    if (CF.rebinding) {
      e.preventDefault();
      CF.rebinding('Mouse' + e.button);
      return;
    }
    if (!CF.state.playing) return;
    const code = 'Mouse' + e.button;
    held[code] = true;
    if (!CF.state.locked) dragging = true;
    const a = actionOf(code);
    if (a === 'break') inp.doBreak = true;
    else if (a === 'place') inp.doPlace = true;
    else if (a === 'jump') inp.jump = true;
  });
  window.addEventListener('mouseup', function (e) {
    dragging = false;
    held['Mouse' + e.button] = false;
  });
  view.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('wheel', function (e) {
    if (CF.state.playing) CF.selectSlot(CF.state.slot + (e.deltaY > 0 ? 1 : -1));
  }, { passive: true });

  // ---------- コントローラー ----------
  // 標準配置：左スティック移動、右スティック視点、A=ジャンプ、B=下降、X=ダッシュ、
  // RT=壊す、LT=置く、LB/RB=ブロック選択、Start=メニュー
  const DEAD = 0.15;
  function dz(v) { return Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD); }

  CF.pollPad = function () {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let g = null;
    for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) { g = pads[i]; break; }
    if (!g) {
      pd.mx = pd.mz = pd.lx = pd.ly = 0;
      pd.sprint = pd.down = pd.up = false;
      pd.prev = [];
      return false;
    }
    const b = g.buttons, ax = g.axes;
    const pressed = function (i) { return !!(b[i] && b[i].pressed); };
    const edge = function (i) { return pressed(i) && !pd.prev[i]; };
    pd.mx = dz(ax[0] || 0);
    pd.mz = dz(ax[1] || 0);
    const sens = 14 * CF.settings.padSens * (CF.settings.padInvertY ? -1 : 1);
    pd.lx = dz(ax[2] || 0) * sens;
    pd.ly = dz(ax[3] || 0) * sens;
    pd.sprint = pressed(2);
    pd.down = pressed(1);
    pd.up = pressed(0);
    if (edge(0)) inp.jump = true;
    if (edge(7)) inp.doBreak = true;
    if (edge(6)) inp.doPlace = true;
    if (edge(4)) CF.selectSlot(CF.state.slot - 1);
    if (edge(5)) CF.selectSlot(CF.state.slot + 1);
    if (edge(8)) CF.toggleInventory();
    if (edge(9) && CF.state.playing) CF.openMenu();
    pd.prev = [];
    for (let i = 0; i < b.length; i++) pd.prev[i] = pressed(i);
    return true;
  };

  // ---------- 毎フレームの集計 ----------
  CF.updateMove = function () {
    let x = 0, z = 0;
    if (isAct('left') || held.ArrowLeft) x -= 1;
    if (isAct('right') || held.ArrowRight) x += 1;
    if (isAct('forward') || held.ArrowUp) z -= 1;
    if (isAct('back') || held.ArrowDown) z += 1;
    x += tk.sx + pd.mx;
    z += tk.sz + pd.mz;
    inp.mx = Math.max(-1, Math.min(1, x));
    inp.mz = Math.max(-1, Math.min(1, z));
    inp.sprint = isAct('sprint') || pd.sprint;
    inp.up = isAct('jump') || tk.up || pd.up;
    inp.down = isAct('descend') || tk.down || pd.down;
    inp.lx += pd.lx;
    inp.ly += pd.ly;
  };

  // ---------- タッチ ----------
  const stick = document.getElementById('stick'), knob = document.getElementById('knob'), look = document.getElementById('look-zone');
  let stickId = null, sCx = 0, sCy = 0;

  function moveStick(e) {
    const R = stick.clientWidth * 0.35;
    let dx = e.clientX - sCx, dy = e.clientY - sCy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    tk.sx = dx / R; tk.sz = dy / R;
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  }
  function releaseStick() {
    stickId = null; tk.sx = 0; tk.sz = 0;
    knob.style.transform = 'translate(0px,0px)';
  }
  stick.addEventListener('pointerdown', function (e) {
    e.stopPropagation();
    stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    const r = stick.getBoundingClientRect();
    sCx = r.left + r.width / 2; sCy = r.top + r.height / 2;
    moveStick(e);
  });
  stick.addEventListener('pointermove', function (e) { if (e.pointerId === stickId) moveStick(e); });
  stick.addEventListener('pointerup', releaseStick);
  stick.addEventListener('pointercancel', releaseStick);

  let lookId = null, lx0 = 0, ly0 = 0, lt0 = 0, lmoved = 0;
  look.addEventListener('pointerdown', function (e) {
    if (!CF.state.playing || lookId !== null) return;
    lookId = e.pointerId;
    look.setPointerCapture(e.pointerId);
    lx0 = e.clientX; ly0 = e.clientY; lt0 = performance.now(); lmoved = 0;
  });
  look.addEventListener('pointermove', function (e) {
    if (e.pointerId !== lookId) return;
    const dx = e.clientX - lx0, dy = e.clientY - ly0;
    lx0 = e.clientX; ly0 = e.clientY;
    lmoved += Math.abs(dx) + Math.abs(dy);
    inp.lx += dx * 1.6; inp.ly += dy * 1.6;
  });
  function endLook(e) {
    if (e.pointerId !== lookId) return;
    if (lmoved < 10 && performance.now() - lt0 < 250) inp.doBreak = true;
    lookId = null;
  }
  look.addEventListener('pointerup', endLook);
  look.addEventListener('pointercancel', function () { lookId = null; });

  function bindTap(id, down, up) {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); down(); });
    if (up) {
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    }
  }
  bindTap('btn-jump', function () { inp.jump = true; tk.up = true; }, function () { tk.up = false; });
  bindTap('btn-down', function () { tk.down = true; }, function () { tk.down = false; });
  bindTap('btn-break', function () { inp.doBreak = true; });
  bindTap('btn-place', function () { inp.doPlace = true; });
  bindTap('btn-menu', function () { CF.openMenu(); });
  bindTap('btn-inv', function () { CF.toggleInventory(); });
})();
