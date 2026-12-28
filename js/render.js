// 描画の初期化：レンダラ、カメラ、光、マテリアル、霧。リアル表現は MOD（api.setRealism）で有効になる
(function () {
  const CF = window.CF;

  CF.realism = false;   // 既定はフラットな表示。リアル表現MODが有効にすると true

  // 現在の表示オプション。リアル表現がオフのときは テクスチャ・AO・影 を使わない
  CF.fx = function () {
    if (!CF.realism) return { texture: !!CF.settings.texture, ao: false, shadows: 'off' };
    return { texture: !!CF.settings.texture, ao: !!CF.settings.ao, shadows: CF.settings.shadows };
  };

  function makeTex(canvas, nearest) {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    t.minFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }

  CF.init3D = function (canvas) {
    const r = (CF.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.setSize(window.innerWidth, window.innerHeight, false);
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    CF.scene = new THREE.Scene();
    CF.scene.background = new THREE.Color(0x87caff);
    CF.scene.fog = new THREE.Fog(0x87caff, 40, 80);

    CF.camera = new THREE.PerspectiveCamera(CF.settings.fov, window.innerWidth / window.innerHeight, 0.1, 400);
    CF.camera.rotation.order = 'YXZ';

    CF.ambient = new THREE.HemisphereLight(0xbfd8ff, 0x3a2d20, 0.5);
    CF.sun = new THREE.DirectionalLight(0xffffff, 0.9);
    CF.scene.add(CF.ambient, CF.sun, CF.sun.target);

    const sc = CF.sun.shadow.camera;
    sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 1; sc.far = 300;
    sc.updateProjectionMatrix();
    CF.sun.shadow.bias = -0.0006;
    CF.sun.shadow.normalBias = 0.04;

    CF.atlasPixel = makeTex(CF.buildAtlas(16), true);
    CF.atlasReal = makeTex(CF.buildAtlas(64), false);

    CF.solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // フラット表示の水（従来どおり）
    CF.waterMatFlat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false });
    // リアル表現の水：太陽の光を約半分だけ反射する（鏡面反射の強さ 0.5、光沢の高い鏡面）
    CF.waterMatReal = new THREE.MeshPhongMaterial({
      vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false,
      specular: new THREE.Color(0.5, 0.5, 0.5), shininess: 90
    });
    CF.waterMat = CF.waterMatFlat;

    // 鏡：フラット表示は普通の色のまま。リアル表現では金属のような反射になり、周りの景色が映る
    CF.envRT = new THREE.WebGLCubeRenderTarget(128);
    CF.envCam = new THREE.CubeCamera(0.5, 400, CF.envRT);
    CF.scene.add(CF.envCam);
    CF.envTimer = 1;
    CF.mirrorMatFlat = new THREE.MeshLambertMaterial({ vertexColors: true });
    CF.mirrorMatReal = new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.95, roughness: 0.04, envMap: CF.envRT.texture
    });

    // 太陽の円（リアル表現のときだけ表示する。位置と色は sky.js の updateSky で決める）
    CF.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(9, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xfff1b8, fog: false, depthWrite: false })
    );
    CF.sunGlow = new THREE.Mesh(
      new THREE.SphereGeometry(18, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.22, fog: false, depthWrite: false })
    );
    CF.sunDisc.visible = CF.sunGlow.visible = false;
    CF.scene.add(CF.sunDisc, CF.sunGlow);

    CF.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 })
    );
    CF.highlight.visible = false;
    CF.scene.add(CF.highlight);

    CF.applyMaterials();
    CF.applyShadows();
    CF.applyFog();

    window.addEventListener('resize', function () {
      CF.camera.aspect = window.innerWidth / window.innerHeight;
      CF.camera.updateProjectionMatrix();
      r.setSize(window.innerWidth, window.innerHeight, false);
    });
  };

  CF.applyMaterials = function () {
    const f = CF.fx();
    const map = f.texture ? (CF.realism ? CF.atlasReal : CF.atlasPixel) : null;
    CF.solidMat.map = map; CF.solidMat.needsUpdate = true;
    CF.waterMatFlat.map = map; CF.waterMatFlat.needsUpdate = true;
    CF.waterMatReal.map = map; CF.waterMatReal.needsUpdate = true;
  };

  CF.applyShadows = function () {
    const mode = CF.fx().shadows;
    const size = { off: 0, low: 1024, high: 2048 }[mode] || 0;
    CF.renderer.shadowMap.enabled = size > 0;
    CF.sun.castShadow = size > 0;
    if (size > 0 && CF.sun.shadow.mapSize.x !== size) {
      CF.sun.shadow.mapSize.set(size, size);
      if (CF.sun.shadow.map) { CF.sun.shadow.map.dispose(); CF.sun.shadow.map = null; }
    }
    CF.chunks.forEach(function (c) {
      if (c.solid) { c.solid.castShadow = size > 0; c.solid.receiveShadow = size > 0; }
      if (c.water) c.water.receiveShadow = size > 0;
    });
    CF.solidMat.needsUpdate = true;
    CF.waterMat.needsUpdate = true;
  };

  // リアル表現のオン・オフ（MODから呼ぶ）。見た目を作り直す
  CF.setRealism = function (on) {
    CF.realism = !!on;
    CF.waterMat = CF.realism ? CF.waterMatReal : CF.waterMatFlat;
    CF.applyMaterials();
    CF.applyShadows();
    CF.rebuildAll();
  };

  CF.applyFov = function () {
    CF.camera.fov = CF.settings.fov;
    CF.camera.updateProjectionMatrix();
  };

  // 鏡に映す景色は、見ている鏡の手前の点から毎フレーム撮る（リアル表現のときだけ）。
  // 鏡の向こう側はブロックに隠れるので、鏡を透かした景色は映らない。撮るときは鏡自身を隠す。
  CF.updateEnv = function () {
    if (!CF.realism || !CF.envCam) return;
    const t = CF.target;
    if (t && CF.blockDef(CF.blk(t.x, t.y, t.z)).mirror) {
      // 見ている鏡の、見ている側の面から少し外に出した点
      CF.envAnchor = { x: t.x + 0.5 + t.nx * 0.55, y: t.y + 0.5 + t.ny * 0.55, z: t.z + 0.5 + t.nz * 0.55 };
    }
    if (!CF.envAnchor) return;
    // 鏡を消すと、その後ろのブロックが透けて映ってしまう。そこで撮るときは、鏡を映さない普通の面に差し替えて、後ろを隠したままにする
    const swapped = [];
    CF.chunks.forEach(function (c) {
      if (c.mirror) { swapped.push([c.mirror, c.mirror.material]); c.mirror.material = CF.mirrorMatFlat; }
    });
    CF.envCam.position.set(CF.envAnchor.x, CF.envAnchor.y, CF.envAnchor.z);
    CF.envCam.update(CF.renderer, CF.scene);
    swapped.forEach(function (s) { s[0].material = s[1]; });
  };

  CF.applyFog = function () {
    const far = CF.settings.renderChunks * CF.CS;
    CF.scene.fog.far = far;
    CF.scene.fog.near = far * 0.55;
  };
})();
