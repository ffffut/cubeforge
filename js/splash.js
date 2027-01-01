// 水しぶきと波紋：プレイヤーが水に入ったとき、しぶきと輪を出す。水面の波は render.js の水の素材で揺らす
(function () {
  const CF = window.CF;
  const GRAVITY = 20;
  const drops = [];     // しぶきの粒
  const rings = [];     // 波紋
  const dropGeo = new THREE.BoxGeometry(0.07, 0.07, 0.07);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.9, depthWrite: false });
  const ringGeo = new THREE.RingGeometry(0.08, 0.14, 28);
  ringGeo.rotateX(-Math.PI / 2);
  let wasIn = false;
  let lastVy = 0;

  function spawn(x, y, z, speed) {
    const n = Math.min(30, Math.max(8, Math.round(speed * 4)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.8 + Math.random() * 2.2;
      const mesh = new THREE.Mesh(dropGeo, dropMat);
      CF.scene.add(mesh);
      drops.push({
        mesh: mesh, x: x, y: y, z: z,
        vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 2 + Math.random() * (0.6 * speed + 1),
        life: 0.9
      });
    }
    for (let k = 0; k < 2; k++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.7, depthWrite: false });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.set(x, y + 0.02, z);
      CF.scene.add(mesh);
      rings.push({ mesh: mesh, mat: mat, life: 1.0 - k * 0.25 });
    }
  }

  function removeDrop(i) {
    CF.scene.remove(drops[i].mesh);
    drops.splice(i, 1);
  }

  function removeRing(i) {
    CF.scene.remove(rings[i].mesh);
    rings[i].mat.dispose();
    rings.splice(i, 1);
  }

  // 毎フレーム：水に入った瞬間にしぶきを出し、粒と波紋を動かす
  CF.updateSplash = function (dt) {
    if (CF.waterU) CF.waterU.uTime.value += dt;
    const p = CF.player;
    const bodyY = Math.floor(p.y + 0.9);
    const inW = CF.blk(Math.floor(p.x), bodyY, Math.floor(p.z)) === CF.B.WATER;
    if (inW && !wasIn) spawn(p.x, bodyY + 0.95, p.z, Math.abs(Math.min(lastVy, 0)));
    wasIn = inW;
    lastVy = p.vy;

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.vy -= GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt;
      d.mesh.position.set(d.x, d.y, d.z);
      if (d.life <= 0) removeDrop(i);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      const grow = 1 + (1 - Math.max(r.life, 0)) * 10;
      r.mesh.scale.set(grow, 1, grow);
      r.mat.opacity = 0.7 * Math.max(r.life, 0);
      if (r.life <= 0) removeRing(i);
    }
  };

  CF.clearSplash = function () {
    while (drops.length) removeDrop(drops.length - 1);
    while (rings.length) removeRing(rings.length - 1);
    wasIn = false;
  };
})();
