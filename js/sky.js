// 空：昼夜の移り変わり、太陽（プレイヤーに追従する影）、星空、流れる雲
(function () {
  const CF = window.CF;
  const DAY = new THREE.Color(0x8fcaff), NIGHT = new THREE.Color(0x0a1230), DUSK = new THREE.Color(0xff8a5c);
  const tmp = new THREE.Color();
  const CLOUD_TILE = 140;

  CF.initSky = function () {
    const n = 1200, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u), r = 280;
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = r * u;
      pos[i * 3 + 2] = r * s * Math.sin(th);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const sm = new THREE.PointsMaterial({
      color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false
    });
    CF.stars = new THREE.Points(sg, sm);
    CF.scene.add(CF.stars);

    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    g.filter = 'blur(6px)';
    for (let i = 0; i < 36; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.35 + Math.random() * 0.45).toFixed(2) + ')';
      g.beginPath();
      g.ellipse(Math.random() * 256, Math.random() * 256, 14 + Math.random() * 26, 8 + Math.random() * 14, 0, 0, Math.PI * 2);
      g.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    CF.cloudTex = tex;
    const cm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 });
    CF.clouds = new THREE.Mesh(new THREE.PlaneGeometry(CLOUD_TILE * 3, CLOUD_TILE * 3), cm);
    CF.clouds.rotation.x = -Math.PI / 2;
    CF.scene.add(CF.clouds);
  };

  // 太陽の円：太陽の方向に置く。リアル表現のときだけ見え、地平線の下では隠す
  function placeSun(px, pz, th, elev, dusk) {
    const dx = Math.cos(th), dy = elev, dz = 0.25;
    const len = Math.hypot(dx, dy, dz);
    const d = 240;
    const x = px + dx / len * d, y = dy / len * d, z = pz + dz / len * d;
    CF.sunDisc.position.set(x, y, z);
    CF.sunGlow.position.set(x, y, z);
    const show = CF.realism && elev > -0.05;
    CF.sunDisc.visible = CF.sunGlow.visible = show;
    // 夕方は太陽が赤みを帯びる
    CF.sunDisc.material.color.setRGB(1, 0.95 - dusk * 0.35, 0.72 - dusk * 0.4);
    CF.sunGlow.material.color.setRGB(1, 0.88 - dusk * 0.3, 0.54 - dusk * 0.3);
  }

  // 雲の板は140マス単位で動かす。雲の模様は世界に固定され、プレイヤーと一緒には流れない
  CF.updateSky = function (phase, dt, px, pz) {
    const th = 2 * Math.PI * phase - Math.PI / 2;
    const elev = Math.sin(th);
    const daylight = Math.min(1, Math.max(0.03, elev * 2.5 + 0.15));
    const dusk = Math.max(0, 1 - Math.abs(elev) * 5);

    tmp.copy(NIGHT).lerp(DAY, daylight).lerp(DUSK, dusk * 0.55);
    CF.scene.background.copy(tmp);
    CF.scene.fog.color.copy(tmp);

    CF.sun.target.position.set(px, 0, pz);
    CF.sun.position.set(px + Math.cos(th) * 120, Math.max(elev, -0.6) * 120, pz + 30);
    placeSun(px, pz, th, elev, dusk);
    CF.sun.intensity = 0.05 + 0.85 * daylight;
    CF.sun.color.setRGB(1, 1 - dusk * 0.3, 1 - dusk * 0.5);
    CF.ambient.intensity = 0.22 + 0.5 * daylight;

    CF.stars.position.set(px, 0, pz);
    CF.stars.visible = CF.settings.stars;
    CF.stars.material.opacity = Math.min(0.9, Math.max(0, (0.2 - elev) * 3));

    CF.clouds.visible = CF.settings.clouds;
    CF.clouds.position.set(Math.round(px / CLOUD_TILE) * CLOUD_TILE, 46, Math.round(pz / CLOUD_TILE) * CLOUD_TILE);
    const cb = 0.35 + 0.65 * daylight;
    CF.clouds.material.color.setRGB(cb, cb + dusk * 0.1, cb);
    CF.cloudTex.offset.x += (dt || 0) * 0.004;
    CF.updateEnv(dt);
  };
})();
