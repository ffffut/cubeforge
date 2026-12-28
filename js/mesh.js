// チャンクごとのメッシュ生成：露出面だけを作り、UVと頂点AOを付ける
(function () {
  const CF = window.CF;
  const B = CF.B, CS = CF.CS, H = CF.H, A = CF.atlas;

  const FACES = [
    { n: [ 1, 0, 0], shade: 0.82, kind: 1, c: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
    { n: [-1, 0, 0], shade: 0.70, kind: 1, c: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
    { n: [ 0, 1, 0], shade: 1.00, kind: 0, c: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
    { n: [ 0,-1, 0], shade: 0.50, kind: 2, c: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
    { n: [ 0, 0, 1], shade: 0.76, kind: 1, c: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
    { n: [ 0, 0,-1], shade: 0.62, kind: 1, c: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] }
  ];
  const UVC = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const AO_LEVEL = [1, 0.86, 0.74, 0.62];
  CF.FACES = FACES;

  // ブロックの色は一度だけ引いてキャッシュする（言語・MOD変更時に破棄）
  let colorCache = new Map();
  CF.invalidateBlocks = function () { colorCache = new Map(); };
  function colorsOf(id) {
    let c = colorCache.get(id);
    if (!c) {
      const d = CF.blockDef(id);
      c = { known: id !== 0 && d.id === id, custom: d.custom, mirror: !!d.mirror, top: d.top, side: d.side, bottom: d.bottom };
      colorCache.set(id, c);
    }
    return c;
  }

  // チャンク周囲の9枚を使って、チャンク境界をまたぐ参照をする
  function makeGet(c) {
    const nb = new Array(9);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const n = CF.chunks.get(CF.key(c.cx + dx, c.cz + dz));
      if (!n) return null;
      nb[(dz + 1) * 3 + (dx + 1)] = n;
    }
    const ox = c.cx * CS, oz = c.cz * CS;
    return function (wx, wy, wz) {
      if (wy < 0 || wy >= H) return 0;
      let lx = wx - ox, lz = wz - oz;
      const ix = lx < 0 ? 0 : (lx >= CS ? 2 : 1);
      const iz = lz < 0 ? 0 : (lz >= CS ? 2 : 1);
      const n = nb[iz * 3 + ix];
      lx -= (ix - 1) * CS; lz -= (iz - 1) * CS;
      return n.data[lx + CS * (lz + CS * wy)];
    };
  }

  function emit(M, get, x, y, z, fi, id, useAO, texOn) {
    const F = FACES[fi];
    const ax = F.n[0] ? 0 : (F.n[1] ? 1 : 2);
    const U = (ax + 1) % 3, V = (ax + 2) % 3;
    const px = x + F.n[0], py = y + F.n[1], pz = z + F.n[2];

    const cs = colorsOf(id);
    const hex = F.kind === 0 ? cs.top : (F.kind === 2 ? cs.bottom : cs.side);
    const useTex = texOn && !cs.custom;
    let r = 1, g = 1, b = 1;
    if (!useTex) {
      r = ((hex >> 16) & 255) / 255; g = ((hex >> 8) & 255) / 255; b = (hex & 255) / 255;
    }
    const jit = (useTex || !CF.realism) ? 1 : 0.92 + 0.16 * CF.hash3(x, y * 6 + fi, z, 5);
    const tile = cs.custom ? CF.BLANK_TILE : CF.tileOf(id, F.kind);
    const col = tile % A.COLS, row = Math.floor(tile / A.COLS);
    const base = M.p.length / 3;

    for (let k = 0; k < 4; k++) {
      const c = F.c[k];
      let br = F.shade * jit;
      if (useAO) {
        const su = c[U] ? 1 : -1, sv = c[V] ? 1 : -1;
        const d1 = [0, 0, 0]; d1[U] = su;
        const d2 = [0, 0, 0]; d2[V] = sv;
        const s1 = CF.isOpaque(get(px + d1[0], py + d1[1], pz + d1[2])) ? 1 : 0;
        const s2 = CF.isOpaque(get(px + d2[0], py + d2[1], pz + d2[2])) ? 1 : 0;
        const cr = CF.isOpaque(get(px + d1[0] + d2[0], py + d1[1] + d2[1], pz + d1[2] + d2[2])) ? 1 : 0;
        const ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + cr);
        br *= AO_LEVEL[ao];
      }
      M.p.push(x + c[0], y + c[1], z + c[2]);
      M.n.push(F.n[0], F.n[1], F.n[2]);
      M.c.push(r * br, g * br, b * br);
      const uc = UVC[k];
      M.uv.push((col + uc[0]) / A.COLS, 1 - (row + uc[1]) / A.ROWS);
    }
    M.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function toMesh(M, mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(M.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(M.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(M.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(M.uv, 2));
    g.setIndex(M.i);
    return new THREE.Mesh(g, mat);
  }

  function disposeChunkMesh(c) {
    if (c.solid) { CF.scene.remove(c.solid); c.solid.geometry.dispose(); c.solid = null; }
    if (c.water) { CF.scene.remove(c.water); c.water.geometry.dispose(); c.water = null; }
    if (c.mirror) { CF.scene.remove(c.mirror); c.mirror.geometry.dispose(); c.mirror = null; }
  }
  CF.disposeChunkMesh = disposeChunkMesh;

  // 8方向の隣がそろっている時だけ作る（AOと境界の面が正しく出るように）
  CF.meshChunk = function (c) {
    const get = makeGet(c);
    if (!get) { c.dirty = true; return false; }
    c.dirty = false;

    const fx = CF.fx();
    const texOn = fx.texture, useAO = fx.ao;
    const S = { p: [], n: [], c: [], uv: [], i: [] };
    const T = { p: [], n: [], c: [], uv: [], i: [] };
    const R = { p: [], n: [], c: [], uv: [], i: [] };   // 鏡（MODが mirror:true で登録したブロック）
    const d = c.data, ox = c.cx * CS, oz = c.cz * CS;

    for (let y = 0; y < H; y++) for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
      let b = d[lx + CS * (lz + CS * y)];
      if (!b) continue;
      if (!colorsOf(b).known) b = B.STONE; // 無効化されたMODのブロックは石として見せる
      const wx = ox + lx, wz = oz + lz;
      for (let fi = 0; fi < 6; fi++) {
        const F = FACES[fi];
        const nb = get(wx + F.n[0], y + F.n[1], wz + F.n[2]);
        if (b === B.WATER) {
          if (nb === B.AIR) emit(T, get, wx, y, wz, fi, b, false, texOn);
        } else if (b === B.GLASS) {
          // ガラスは半透明なので、水と同じ描画列に入れる
          if (nb !== B.GLASS && !CF.isOpaque(nb)) emit(T, get, wx, y, wz, fi, b, false, texOn);
        } else if (colorsOf(b).mirror) {
          if (!CF.isOpaque(nb)) emit(R, get, wx, y, wz, fi, b, useAO, texOn);
        } else if (!CF.isOpaque(nb)) {
          emit(S, get, wx, y, wz, fi, b, useAO, texOn);
        }
      }
    }

    disposeChunkMesh(c);
    const sh = fx.shadows !== 'off';
    if (S.i.length) {
      c.solid = toMesh(S, CF.solidMat);
      c.solid.castShadow = sh;
      c.solid.receiveShadow = sh;
      CF.scene.add(c.solid);
    }
    if (T.i.length) {
      c.water = toMesh(T, CF.waterMat);
      c.water.receiveShadow = sh;
      CF.scene.add(c.water);
    }
    if (R.i.length) {
      c.mirror = toMesh(R, CF.realism ? CF.mirrorMatReal : CF.mirrorMatFlat);
      c.mirror.castShadow = sh;
      c.mirror.receiveShadow = sh;
      CF.scene.add(c.mirror);
    }
    return true;
  };

  // 全チャンクを作り直す（テクスチャやAOの設定変更時）。実際の作成は毎フレームの予算内で行う
  CF.rebuildAll = function () {
    CF.invalidateBlocks();
    CF.chunks.forEach(function (c) { c.dirty = true; });
  };
})();
