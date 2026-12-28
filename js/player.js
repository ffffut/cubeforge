// プレイヤー：移動、重力、衝突、生存（体力・落下ダメージ・再出現）、創造（飛行）
(function () {
  const CF = window.CF;
  const P = CF.PLAYER;
  const MAX_HP = 20;   // 体力。2で1ハート

  CF.player = { x: 0.5, y: 30, z: 0.5, vy: 0, onGround: false, yaw: 0, pitch: -0.15,
                hp: MAX_HP, fall: 0, sinceHurt: 99, step: 0 };

  CF.hitsBox = function (x, y, z) {
    const x0 = Math.floor(x - P.R), x1 = Math.floor(x + P.R - 1e-4);
    const y0 = Math.floor(y), y1 = Math.floor(y + P.HEIGHT - 1e-4);
    const z0 = Math.floor(z - P.R), z1 = Math.floor(z + P.R - 1e-4);
    for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) {
      if (CF.isSolid(CF.blk(xx, yy, zz))) return true;
    }
    return false;
  };

  CF.respawn = function () {
    const ht = CF.terrainH(0, 0);
    const p = CF.player;
    p.x = 0.5; p.z = 0.5;
    p.y = Math.max(ht, CF.SEA) + 0.5;
    p.vy = 0; p.onGround = false; p.fall = 0;
    p.hp = MAX_HP; p.sinceHurt = 99;
    if (CF.updateHearts) CF.updateHearts();
  };

  CF.damage = function (n) {
    if (CF.settings.mode !== 'survival' || n <= 0) return;
    const p = CF.player;
    p.hp = Math.max(0, p.hp - n);
    p.sinceHurt = 0;
    CF.sfx('hurt');
    if (CF.updateHearts) CF.updateHearts();
    if (p.hp <= 0) {
      CF.toast(CF.t('msg.died'));
      CF.respawn();
    }
  };

  CF.step = function (dt, active) {
    const p = CF.player, inp = CF.input;
    const flying = CF.settings.mode === 'creative';
    let vx = 0, vz = 0;

    if (active) {
      let fx = inp.mx, fz = inp.mz;
      const len = Math.hypot(fx, fz);
      if (len > 1) { fx /= len; fz /= len; }
      const sp = inp.sprint ? (flying ? 14 : 7.0) : (flying ? 9 : 4.6);
      const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
      vx = (-s * (-fz) + c * fx) * sp;
      vz = (-c * (-fz) - s * fx) * sp;
    }

    const x0 = p.x, z0 = p.z;
    const nx = p.x + vx * dt;
    if (!CF.hitsBox(nx, p.y, p.z)) p.x = nx;
    else if (p.onGround && !CF.hitsBox(nx, p.y + 1.05, p.z)) { p.x = nx; p.y += 1.05; }

    const nz = p.z + vz * dt;
    if (!CF.hitsBox(p.x, p.y, nz)) p.z = nz;
    else if (p.onGround && !CF.hitsBox(p.x, p.y + 1.05, nz)) { p.z = nz; p.y += 1.05; }

    // 歩く音
    if (p.onGround) {
      p.step += Math.hypot(p.x - x0, p.z - z0);
      if (p.step > 2.4) { p.step = 0; CF.sfx('step'); }
    }

    if (flying) {
      // 創造：重力なし。ジャンプで上昇、下降キーで下降
      let vy = 0;
      if (active) { if (inp.up) vy += 8; if (inp.down) vy -= 8; }
      p.vy = vy;
      const ny = p.y + vy * dt;
      if (!CF.hitsBox(p.x, ny, p.z)) p.y = ny; else p.vy = 0;
      p.onGround = false;
      p.fall = 0;
    } else {
      p.vy = Math.max(p.vy - 30 * dt, -45);
      if (active && inp.jump && p.onGround) { p.vy = 9.2; CF.sfx('jump'); }
      if (active && inp.up && p.onGround) p.vy = Math.max(p.vy, 9.2);

      const ny = p.y + p.vy * dt;
      if (CF.hitsBox(p.x, ny, p.z)) {
        if (p.vy < 0) {
          // 着地：落下距離に応じてダメージ（3マスまでは平気）
          if (p.fall > 3) CF.damage(Math.floor(p.fall - 3));
          p.fall = 0;
          p.onGround = true;
        }
        p.vy = 0;
      } else {
        if (p.vy < 0) p.fall += -p.vy * dt;
        p.y = ny;
        p.onGround = false;
      }
    }

    if (p.y < -12) {
      if (flying) { CF.respawn(); }
      else { CF.damage(MAX_HP); }
    }

    // 体力の自然回復（5秒ダメージを受けなければ、1秒に1ハート分）
    p.sinceHurt += dt;
    if (CF.settings.mode === 'survival' && p.hp > 0 && p.hp < MAX_HP && p.sinceHurt > 5) {
      p.hp = Math.min(MAX_HP, p.hp + dt * 1);
      if (CF.updateHearts) CF.updateHearts();
    }
  };

  CF.MAX_HP = MAX_HP;
})();
