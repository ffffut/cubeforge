// 描画の初期化：レンダラ、カメラ、光、マテリアル、霧。リアル表現は MOD（api.setRealism）で有効になる
(function () {
  const CF = window.CF;

  CF.realism = false;   // 既定はフラットな表示。リアル表現MODが有効にすると true

  // 現在の表示オプション。リアル表現がオフのときは テクスチャ・AO・影 を使わない
  CF.fx = function () {
    if (!CF.realism) return { texture: !!CF.settings.texture, ao: false, shadows: 'off' };
    return { texture: !!CF.settings.texture, ao: !!CF.settings.ao, shadows: CF.effQuality() === 'low' ? 'off' : CF.settings.shadows };
  };

  function makeTex(canvas, nearest) {
    const t = new THREE.CanvasTexture(canvas);
    t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    t.minFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }

  // 描画品質：auto は端末で決める（タッチ端末・CPU のコアが 4 つ以下なら軽い）
  CF.effQuality = function () {
    const q = CF.settings.quality;
    if (q === 'low' || q === 'normal' || q === 'high') return q;
    return (CF.isTouch || (navigator.hardwareConcurrency || 4) <= 4) ? 'low' : 'normal';
  };
  CF.pixelRatio = function () {
    const q = CF.effQuality();
    if (q === 'low') return 1;
    return Math.min(window.devicePixelRatio || 1, q === 'normal' ? 1.5 : 2);
  };
  // 描画距離。軽いときは 3 チャンクまで
  CF.effChunks = function () {
    const R = CF.settings.renderChunks;
    return CF.effQuality() === 'low' ? Math.min(R, 3) : R;
  };
  CF.applyQuality = function () {
    CF.renderer.setPixelRatio(CF.pixelRatio());
    CF.renderer.setSize(window.innerWidth, window.innerHeight, false);
    CF.applyShadows();
    CF.applyFog();
  };

  CF.init3D = function (canvas) {
    const r = (CF.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: CF.effQuality() !== 'low' }));
    r.setPixelRatio(CF.pixelRatio());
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
    // 水面の波：リアル表現のとき、上向きの面を時間で揺らす（頂点を動かすだけなので軽い）
    CF.waterU = { uTime: { value: 0 } };
    CF.waterMatReal.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, CF.waterU);
      shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' +
        '  vec4 wpos = modelMatrix * vec4(position, 1.0);\n' +
        '  transformed.y += step(0.5, normal.y) * (sin(uTime * 1.6 + wpos.x * 0.9) * 0.035 + sin(uTime * 1.1 + wpos.z * 1.3) * 0.028);');
    };

    // 太陽の円（リアル表現のときだけ表示する。位置と色は sky.js の updateSky で決める）
    CF.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(9, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xfff1b8, fog: false, depthWrite: false })
    );
    // 太陽のまわりの光のにじみ（中心が明るく、外へ柔らかく消える）
    const gc = document.createElement('canvas');
    gc.width = gc.height = 128;
    const gx = gc.getContext('2d');
    const grd = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.18, 'rgba(255,255,255,0.75)');
    grd.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    gx.fillStyle = grd;
    gx.fillRect(0, 0, 128, 128);
    const glowTex = new THREE.CanvasTexture(gc);
    CF.sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffe08a, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, fog: false, depthWrite: false
    }));
    CF.sunGlow.scale.set(150, 150, 1);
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

  CF.applyFog = function () {
    const far = CF.effChunks() * CF.CS;
    CF.scene.fog.far = far;
    CF.scene.fog.near = far * 0.55;
  };
})();
