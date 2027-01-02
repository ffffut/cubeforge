// ドロップ：サバイバルで壊したブロックは、小さなアイテムになって落ちる。近づくと拾える
(function () {
  const CF = window.CF;
  const SIZE = 0.3;        // アイテムの一辺（マス）
  const PICK = 1.6;        // 拾える距離（マス）
  const LIFE = 300;        // この秒数たったら消える
  const FAR = 48;          // プレイヤーからこれ以上離れたら消える
  const GRAVITY = 22;
  const drops = [];
  const geo = new THREE.BoxGeometry(SIZE, SIZE, SIZE);
  const mats = new Map();

  function matFor(id) {
    let m = mats.get(id);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: CF.blockDef(id).top });
      mats.set(id, m);
    }
    return m;
  }

  function remove(i) {
    const d = drops[i];
    CF.scene.remove(d.mesh);
    drops.splice(i, 1);
  }

  // 壊したブロックの位置（マスの中心の少し上）からアイテムを出す
  CF.spawnDrop = function (x, y, z, id) {
    if (!id) return;
    const mesh = new THREE.Mesh(geo, matFor(id));
    CF.scene.add(mesh);
    drops.push({ id: id, mesh: mesh, x: x + 0.5, y: y + 0.1, z: z + 0.5, vy: 0, age: 0, grounded: false });
  };

  CF.clearDrops = function () {
    while (drops.length) remove(drops.length - 1);
  };

  // 毎フレーム：落下、回転、拾う、消える
  CF.updateDrops = function (dt, px, py, pz) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt;
      const gx = Math.floor(d.x), gz = Math.floor(d.z);

      if (d.grounded) {
        // 下のブロックが消えたら、また落ちる
        if (!CF.isSolid(CF.blk(gx, Math.floor(d.y - 0.01), gz))) d.grounded = false;
      }
      if (!d.grounded) {
        d.vy -= GRAVITY * dt;
        const ny = d.y + d.vy * dt;
        if (d.vy < 0 && CF.isSolid(CF.blk(gx, Math.floor(ny), gz))) {
          d.y = Math.floor(ny) + 1;   // 固い所の上に乗る
          d.vy = 0;
          d.grounded = true;
        } else {
          d.y = ny;
        }
      }

      const bob = d.grounded ? Math.sin(d.age * 3) * 0.04 : 0;
      d.mesh.position.set(d.x, d.y + SIZE / 2 + bob, d.z);
      d.mesh.rotation.y = d.age * 1.5;

      // 拾う（出てすぐは拾えない。プレイヤーの胸の辺りとの距離で判定）
      const ex = d.x - px, ey = (d.y + SIZE / 2) - (py + 0.8), ez = d.z - pz;
      if (d.age > 0.4 && ex * ex + ey * ey + ez * ez < PICK * PICK) {
        if (CF.addItem(d.id) === 0) {
          CF.sfx('ui');
          remove(i);
          continue;
        }
      }

      if (d.age > LIFE || d.y < 0 || Math.hypot(d.x - px, d.z - pz) > FAR) remove(i);
    }
  };
})();
