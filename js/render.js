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

    // 見ている鏡の平面の反射（鏡を見ている側から映す）。同じ平面の面だけがこれを使う
    CF.reflRT = new THREE.WebGLRenderTarget(1, 1);
    CF.reflCam = new THREE.PerspectiveCamera();
    CF.reflU = {
      uRefl: { value: CF.reflRT.texture },
      uReflVP: { value: new THREE.Matrix4() },
      uPlaneP: { value: new THREE.Vector3() },
      uPlaneN: { value: new THREE.Vector3(0, 1, 0) },
      uOn: { value: 0 }
    };
    CF.mirrorMatReal.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, CF.reflU);
      shader.vertexShader = 'varying vec3 vWPos;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'varying vec3 vWPos;\nuniform sampler2D uRefl;\nuniform mat4 uReflVP;\nuniform vec3 uPlaneP;\nuniform vec3 uPlaneN;\nuniform float uOn;\n' +
        shader.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' +
        '  if (uOn > 0.5 && abs(dot(vWPos - uPlaneP, uPlaneN)) < 0.03) {\n' +
        '    vec4 rc = uReflVP * vec4(vWPos, 1.0);\n' +
        '    gl_FragColor = vec4(texture2D(uRefl, rc.xy / rc.w).rgb, 1.0);\n' +
        '  }');
    };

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
      // 鏡の映りは半分の解像度で描く（重さを抑える）
      CF.reflRT.setSize(Math.max(1, (window.innerWidth * r.getPixelRatio()) >> 1), Math.max(1, (window.innerHeight * r.getPixelRatio()) >> 1));
    });
    CF.reflRT.setSize(Math.max(1, (window.innerWidth * r.getPixelRatio()) >> 1), Math.max(1, (window.innerHeight * r.getPixelRatio()) >> 1));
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
  const V3 = THREE.Vector3, M4 = THREE.Matrix4;
  const _cp = new V3(), _look = new V3(), _tgt = new V3(), _up = new V3(), _rot = new M4(), _tmp = new V3();
  const _pl = new THREE.Plane(), _clip = new THREE.Vector4(), _q = new THREE.Vector4(), _c = new THREE.Vector4();
  const _tm = new M4();
  const _bias = new M4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  // 平面 P・法線 N（見ている側）の鏡に映したカメラを作る。平面より向こうは斜めの切り口で描かない
  function planarReflect(P, N) {
    const cam = CF.camera;
    _cp.setFromMatrixPosition(cam.matrixWorld);
    if (_tmp.copy(_cp).sub(P).dot(N) <= 0) return false;   // 鏡の裏側から見ているときは映さない
    const kc = 2 * _tmp.dot(N);
    const vpos = _cp.clone().addScaledVector(N, -kc);
    _rot.extractRotation(cam.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_cp);
    _tgt.copy(_look).sub(P);
    _tgt.copy(_look).addScaledVector(N, -2 * _tmp.copy(_look).sub(P).dot(N));
    _up.set(0, 1, 0).applyMatrix4(_rot);
    _up.addScaledVector(N, -2 * _up.dot(N));
    const vc = CF.reflCam;
    vc.position.copy(vpos);
    vc.up.copy(_up);
    vc.lookAt(_tgt);
    vc.near = cam.near; vc.far = cam.far;
    vc.updateMatrixWorld();
    vc.projectionMatrix.copy(cam.projectionMatrix);
    // 平面を映すカメラの座標に直して、斜めの切り口にする（後ろのものは描かない＝透けない）
    _pl.setFromNormalAndCoplanarPoint(N, P).applyMatrix4(vc.matrixWorldInverse);
    _clip.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const pm = vc.projectionMatrix.elements;
    _q.x = (Math.sign(_clip.x) + pm[8]) / pm[0];
    _q.y = (Math.sign(_clip.y) + pm[9]) / pm[5];
    _q.z = -1.0;
    _q.w = (1.0 + pm[10]) / pm[14];
    _c.copy(_clip).multiplyScalar(2.0 / _clip.dot(_q));
    pm[2] = _c.x; pm[6] = _c.y; pm[10] = _c.z + 1.0 - 0.003; pm[14] = _c.w;
    _tm.multiplyMatrices(_bias, vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    CF.reflU.uReflVP.value.copy(_tm);
    return true;
  }

  // 鏡の景色を撮る。リアル表現のときだけ毎フレーム。鏡の面は、同じ平面なら平面反射、それ以外は周りの景色（キューブ）を映す
  CF.updateEnv = function () {
    if (!CF.realism || !CF.envCam) { CF.reflU.uOn.value = 0; return; }
    const t = CF.target;
    if (t && CF.blockDef(CF.blk(t.x, t.y, t.z)).mirror) {
      CF.planeP = new V3(t.x + 0.5 + t.nx * 0.5, t.y + 0.5 + t.ny * 0.5, t.z + 0.5 + t.nz * 0.5);
      CF.planeN = new V3(t.nx, t.ny, t.nz);
      // 周りの景色を撮る点：見ている鏡の少し外
      CF.envAnchor = { x: t.x + 0.5 + t.nx * 0.55, y: t.y + 0.5 + t.ny * 0.55, z: t.z + 0.5 + t.nz * 0.55 };
    }
    // 鏡のメッシュは撮るとき普通の面に差し替える（鏡を消すと、後ろのブロックが透けるため）
    const hideMirrors = function (on) {
      CF.chunks.forEach(function (c) {
        if (!c.mirror) return;
        if (on) { c.mirror._saved = c.mirror.material; c.mirror.material = CF.mirrorMatFlat; }
        else { c.mirror.material = c.mirror._saved; }
      });
    };
    if (CF.planeP && planarReflect(CF.planeP, CF.planeN)) {
      CF.reflU.uOn.value = 1;
      CF.reflU.uPlaneP.value.copy(CF.planeP);
      CF.reflU.uPlaneN.value.copy(CF.planeN);
      // 平面反射では鏡の面そのものを消す（平面より向こうは斜めの切り口で描かれないので、後ろは映らない）
      const vis = [];
      CF.chunks.forEach(function (c) { if (c.mirror && c.mirror.visible) { c.mirror.visible = false; vis.push(c.mirror); } });
      CF.renderer.setRenderTarget(CF.reflRT);
      CF.renderer.clear();
      CF.renderer.render(CF.scene, CF.reflCam);
      CF.renderer.setRenderTarget(null);
      vis.forEach(function (m) { m.visible = true; });
    } else {
      CF.reflU.uOn.value = 0;
    }
    if (!CF.envAnchor) return;
    hideMirrors(true);
    CF.envCam.position.set(CF.envAnchor.x, CF.envAnchor.y, CF.envAnchor.z);
    CF.envCam.update(CF.renderer, CF.scene);
    hideMirrors(false);
  };

  CF.applyFog = function () {
    const far = CF.settings.renderChunks * CF.CS;
    CF.scene.fog.far = far;
    CF.scene.fog.near = far * 0.55;
  };
})();
