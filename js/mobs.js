// モブ：ポロン（おだやかな生き物。昼、草の上に出て歩き回る。たたくと逃げる）
//       ヤミッコ（夜のサバイバルに出る。近づくと追ってきて体力を減らす）
// 保存はしない（ドロップと同じく、世界を出ると消える）
(function () {
  const CF = window.CF;
  const B = CF.B;
  const GRAVITY = 24;
  const SPAWN_EVERY = 1.5;   // 出現を試す間隔（秒）
  const SPAWN_MIN = 10, SPAWN_MAX = 18;   // プレイヤーからの距離（マス）
  const DESPAWN = 44;        // これより遠いと消える
  const CHASE = 16;          // ヤミッコが追い始める距離
  const HIT_COOL = 0.35;     // 連続で叩ける間隔
  const HURT_COOL = 1.0;     // ヤミッコが触れられる間隔
  const CAP = { poron: 6, yamikko: 5 };

  const KINDS = {
    poron: {
      name: 'poron', hostile: false, hp: 3, speed: 1.0, height: 0.9,
      parts: [
        { s: [0.6, 0.5, 0.7], o: [0, 0.4, 0], c: 0xf4ead2 },
        { s: [0.45, 0.45, 0.45], o: [0, 0.75, 0.4], c: 0xfff8ec },
        { s: [0.14, 0.3, 0.14], o: [0.2, 0.15, 0.25], c: 0x8a6a4a, leg: true },
        { s: [0.14, 0.3, 0.14], o: [-0.2, 0.15, 0.25], c: 0x8a6a4a, leg: true },
        { s: [0.14, 0.3, 0.14], o: [0.2, 0.15, -0.25], c: 0x8a6a4a, leg: true },
        { s: [0.14, 0.3, 0.14], o: [-0.2, 0.15, -0.25], c: 0x8a6a4a, leg: true }
      ]
    },
    yamikko: {
      name: 'yamikko', hostile: true, hp: 3, speed: 2.2, height: 1.0,
      parts: [
        { s: [0.5, 0.9, 0.5], o: [0, 0.45, 0], c: 0x3b2450 },
        { s: [0.12, 0.12, 0.05], o: [0.12, 0.7, 0.26], c: 0xff3344, eye: true },
        { s: [0.12, 0.12, 0.05], o: [-0.12, 0.7, 0.26], c: 0xff3344, eye: true },
        { s: [0.18, 0.2, 0.18], o: [0.13, 0.1, 0], c: 0x24132f, leg: true },
        { s: [0.18, 0.2, 0.18], o: [-0.13, 0.1, 0], c: 0x24132f, leg: true }
      ]
    }
  };

  // 文言（ja / en。他の言語は英語）
  const MT = {
    ja: { poron: 'ポロン', yamikko: 'ヤミッコ', killed: '{name}をたおした' },
    en: { poron: 'Poron', yamikko: 'Yamikko', killed: 'Defeated {name}' }
  };
  function mt(key, vars) {
    const d = MT[CF.lang()] || MT.en;
    let s = d[key] !== undefined ? d[key] : MT.en[key];
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  }

  const list = [];
  const geo = new THREE.BoxGeometry(1, 1, 1);
  let spawnT = SPAWN_EVERY;

  CF.mobList = list;

  function isNight() { return Math.cos(2 * Math.PI * CF.phase) > 0.5; }
  function count(kind) {
    let n = 0;
    for (let i = 0; i < list.length; i++) if (list[i].kind === kind) n++;
    return n;
  }

  function makeMob(kind, x, y, z) {
    const K = KINDS[kind];
    const group = new THREE.Group();
    const mob = {
      kind: kind, K: K, group: group, x: x, y: y, z: z, vy: 0, grounded: false,
      yaw: Math.random() * Math.PI * 2, dirX: 0, dirZ: 0, walkT: 0, idle: 0,
      hp: K.hp, flee: 0, flash: 0, cool: 0, hitCool: 0, dayT: 0, kvx: 0, kvz: 0,
      legs: [], mats: []
    };
    K.parts.forEach(function (p) {
      const mat = p.eye
        ? new THREE.MeshBasicMaterial({ color: p.c })
        : new THREE.MeshLambertMaterial({ color: p.c });
      if (!p.eye) mob.mats.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(p.s[0], p.s[1], p.s[2]);
      m.position.set(p.o[0], p.o[1], p.o[2]);
      group.add(m);
      if (p.leg) mob.legs.push(m);
    });
    CF.scene.add(group);
    return mob;
  }

  function removeMob(m) {
    CF.scene.remove(m.group);
    m.group.children.forEach(function (c) { if (c.material) c.material.dispose(); });
    const i = list.indexOf(m);
    if (i >= 0) list.splice(i, 1);
  }

  // 足元（高さ y のマス）に、体の幅ぶんの障害があるか。water=true なら水も障害にする
  function blockedAt(x, y, z, water) {
    const r = 0.3;
    const y0 = Math.floor(y);
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r - 1e-3);
    const z0 = Math.floor(z - r), z1 = Math.floor(z + r - 1e-3);
    for (let xx = x0; xx <= x1; xx++) for (let zz = z0; zz <= z1; zz++) {
      const b = CF.blk(xx, y0, zz);
      if (CF.isSolid(b) || (water && b === B.WATER)) return true;
    }
    return false;
  }

  // 水平に動かす。段差は1マスだけ跳び越える。動けなかったら、その軸が塞がっている
  function moveH(m, dx, dz) {
    let bx = false, bz = false;
    if (dx !== 0) {
      const nx = m.x + dx;
      if (blockedAt(nx, m.y + 0.2, m.z, true)) {
        if (m.grounded && !blockedAt(nx, m.y + 1.05, m.z, true)) { m.vy = 7.5; m.grounded = false; }
        else bx = true;
      } else m.x = nx;
    }
    if (dz !== 0) {
      const nz = m.z + dz;
      if (blockedAt(m.x, m.y + 0.2, nz, true)) {
        if (m.grounded && !blockedAt(m.x, m.y + 1.05, nz, true)) { m.vy = 7.5; m.grounded = false; }
        else bz = true;
      } else m.z = nz;
    }
    return bx || bz;
  }

  function fall(m, dt) {
    if (m.grounded && !blockedAt(m.x, m.y - 0.05, m.z, false)) m.grounded = false;
    if (m.grounded) return;
    m.vy -= GRAVITY * dt;
    const ny = m.y + m.vy * dt;
    if (m.vy < 0 && blockedAt(m.x, ny, m.z, false)) {
      m.y = Math.floor(ny) + 1;
      m.vy = 0;
      m.grounded = true;
    } else {
      m.y = ny;
    }
  }

  // 散歩：ときどき止まり、ときどき向きを変えて歩く
  function wander(m, dt) {
    m.idle -= dt;
    if (m.idle <= 0) {
      if (Math.random() < 0.4) { m.dirX = 0; m.dirZ = 0; m.idle = 1.5 + Math.random() * 2.5; }
      else {
        const a = Math.random() * Math.PI * 2;
        m.dirX = Math.cos(a); m.dirZ = Math.sin(a);
        m.idle = 1.5 + Math.random() * 2;
      }
    }
  }

  // 出現：昼は草の上にポロン、夜のサバイバルではヤミッコも出る
  function trySpawn(night) {
    const p = CF.player;
    const kinds = [];
    if (count('poron') < CAP.poron) kinds.push('poron');
    if (night && CF.settings.mode === 'survival' && count('yamikko') < CAP.yamikko) kinds.push('yamikko');
    if (!kinds.length) return;
    const kind = kinds[(Math.random() * kinds.length) | 0];
    const a = Math.random() * Math.PI * 2;
    const d = SPAWN_MIN + Math.random() * (SPAWN_MAX - SPAWN_MIN);
    const gx = Math.floor(p.x + Math.cos(a) * d), gz = Math.floor(p.z + Math.sin(a) * d);
    if (!CF.chunkOf(gx, gz)) return;   // まだ読み込まれていない場所には出さない
    for (let y = Math.min(CF.H - 3, Math.floor(p.y) + 10); y >= 1; y--) {
      const g = CF.blk(gx, y, gz);
      if (!CF.isSolid(g)) continue;
      if (CF.blk(gx, y + 1, gz) !== B.AIR || CF.blk(gx, y + 2, gz) !== B.AIR) return;
      if (kind === 'poron' && g !== B.GRASS) return;
      list.push(makeMob(kind, gx + 0.5, y + 1, gz + 0.5));
      return;
    }
  }

  CF.spawnMob = function (kind, x, y, z) {
    if (!KINDS[kind]) return null;
    const m = makeMob(kind, x, y, z);
    list.push(m);
    return m;
  };

  CF.clearMobs = function () {
    while (list.length) removeMob(list[list.length - 1]);
  };

  // 毎フレーム：出現、動き、ヤミッコの攻撃、消える
  CF.updateMobs = function (dt) {
    const p = CF.player;
    const night = isNight();
    spawnT -= dt;
    if (spawnT <= 0) { spawnT = SPAWN_EVERY; trySpawn(night); }

    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i];
      const K = m.K;
      const ex = m.x - p.x, ez = m.z - p.z;
      const dist = Math.max(Math.hypot(ex, ez), 0.01);
      m.cool = Math.max(0, m.cool - dt);
      m.hitCool = Math.max(0, m.hitCool - dt);
      m.flash = Math.max(0, m.flash - dt);

      if (dist > DESPAWN || m.y < -2) { removeMob(m); continue; }

      let speed = K.speed;
      if (K.hostile) {
        if (!night) { m.dayT += dt; if (m.dayT > 4) { removeMob(m); continue; } }
        else m.dayT = 0;
        if (dist < CHASE) {
          m.dirX = -ex / dist; m.dirZ = -ez / dist;
        } else {
          wander(m, dt);
        }
        // 触れたら体力を減らす（生存のときだけ効く）
        if (dist < 1.2 && Math.abs(p.y - m.y) < 1.8 && m.cool <= 0) {
          CF.damage(2);
          m.cool = HURT_COOL;
        }
      } else {
        if (m.flee > 0) {
          m.flee -= dt;
          m.dirX = ex / dist; m.dirZ = ez / dist;
          speed = 1.6;
        } else {
          wander(m, dt);
        }
      }

      m.kvx *= Math.exp(-8 * dt);
      m.kvz *= Math.exp(-8 * dt);
      const mv = speed * dt;
      const blocked = moveH(m, m.dirX * mv + m.kvx * dt, m.dirZ * mv + m.kvz * dt);
      if (blocked && !K.hostile) m.idle = 0;
      fall(m, dt);

      const moving = Math.hypot(m.dirX, m.dirZ) > 0.01;
      if (moving) m.yaw = Math.atan2(m.dirX, m.dirZ);
      m.walkT += dt * (moving ? speed * 4 : 0);
      m.group.position.set(m.x, m.y, m.z);
      m.group.rotation.y = m.yaw;
      const swing = moving ? Math.sin(m.walkT) * 0.6 : 0;
      m.legs.forEach(function (leg, k) { leg.rotation.x = k % 2 ? -swing : swing; });
      const red = m.flash > 0 ? 0x661111 : 0x000000;
      m.mats.forEach(function (mat) { mat.emissive.setHex(red); });
    }
  };

  // 叩く：レイがモブに当たれば叩いて true（ブロックは壊さない）。maxDist より手前にあるものだけ
  function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
    let tmin = -Infinity, tmax = Infinity;
    const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) {
        if (o[i] < lo[i] || o[i] > hi[i]) return null;
      } else {
        let t1 = (lo[i] - o[i]) / d[i], t2 = (hi[i] - o[i]) / d[i];
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    if (tmax < 0) return null;
    return Math.max(tmin, 0);
  }

  CF.mobAttack = function (ox, oy, oz, dx, dy, dz, maxDist) {
    let best = null, bestT = Infinity;
    list.forEach(function (m) {
      const h = m.K.height;
      const t = rayBox(ox, oy, oz, dx, dy, dz, m.x - 0.32, m.y, m.z - 0.32, m.x + 0.32, m.y + h, m.z + 0.32);
      if (t !== null && t <= maxDist && t < bestT) { best = m; bestT = t; }
    });
    if (!best) return false;
    if (best.hitCool > 0) return true;
    best.hitCool = HIT_COOL;
    best.hp -= 1;
    best.flash = 0.25;
    CF.sfx('break');
    const p = CF.player;
    const kx = best.x - p.x, kz = best.z - p.z, kd = Math.max(Math.hypot(kx, kz), 0.01);
    best.kvx = (kx / kd) * 3;
    best.kvz = (kz / kd) * 3;
    if (!best.K.hostile) { best.flee = 3; best.idle = 0; }
    if (best.hp <= 0) {
      CF.message(mt('killed', { name: mt(best.kind) }));
      removeMob(best);
    }
    return true;
  };

  CF.mobIsNight = isNight;
})();
