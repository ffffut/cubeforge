// テクスチャ・アトラスの生成（8×8枚のタイル、末尾の1枚は無地）
// 16px：通常の表示。くっきりしたドット絵（独自のパレット）
// 64px：リアル表現（影MOD）用。細かい粒とむらを入れる
(function () {
  const CF = window.CF;
  CF.atlas = { COLS: 8, ROWS: 8 };
  const COLS = CF.atlas.COLS, ROWS = CF.atlas.ROWS;

  function mix(a, b, k) {
    k = Math.max(0, Math.min(1, k));
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return [ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k];
  }

  // 0..31 の座標で描く基本パターン
  function base(id, kind, x, y, t) {
    const n = CF.noise2(x / 6, y / 6, t + 3);
    const f = CF.hash3(x, y, t, 21);
    switch (id) {
      case 1: // 草
        if (kind === 0) return f > 0.92 ? [0x9a, 0xd4, 0x6a] : mix(0x5ea83a, 0x84c251, n * 0.8 + f * 0.2);
        if (kind === 1) {
          const edge = y + (n * 8 - 4);
          return edge < 8 ? mix(0x5ea83a, 0x78b84a, f * 0.5) : mix(0x8b6a42, 0x6f5030, f * 0.5 + n * 0.3);
        }
        return mix(0x8b6a42, 0x6f5030, n * 0.6 + f * 0.4);
      case 2: // 土
        return f > 0.97 ? [0x5a, 0x41, 0x28] : mix(0x7e5b36, 0x9a7048, n * 0.7 + f * 0.3);
      case 3: // 石
        return mix(0x6f7379, 0xa0a4aa, n * 0.6 + f * 0.4);
      case 4: // 砂
        return mix(0xd8c17d, 0xf0e2a6, f * 0.5 + n * 0.5);
      case 5: // 原木
        if (kind === 1) {
          const stripe = Math.sin(x * 1.1 + n * 4) * 0.5 + 0.5;
          return mix(0x3d2a18, 0x6b4a2a, stripe * 0.7 + f * 0.3);
        } else {
          const r = Math.hypot(x - 15.5, y - 15.5);
          const v = 0.5 + 0.5 * Math.sin(r * 1.2 + n * 3);
          return mix(0x9c7a4b, 0xc9a86e, v);
        }
      case 6: // 葉
        if (f > 0.9) return [0x1d, 0x4a, 0x1f];
        return mix(0x2f6e2e, 0x58a84a, n * 0.7 + f * 0.3);
      case 7: // 雪
        return kind === 2 ? mix(0xc9d4df, 0xdde6ee, f) : mix(0xeef4fa, 0xffffff, f * 0.6 + n * 0.4);
      case 8: // 水
        return mix(0x1f5fb8, 0x4f9be0, 0.5 + 0.5 * Math.sin(x * 0.7 + n * 4 + y * 0.2));
      case 9: // 岩盤
        return mix(0x222426, 0x4a4d52, f * 0.7 + n * 0.3);
      case 10: { // 板材
        if (y % 8 === 0) return [0x6d, 0x4a, 0x26];
        const plank = Math.floor(y / 8);
        const tint = CF.hash3(plank, 0, t, 5) * 0.2;
        return mix(0xa8753e, 0xc99460, n * 0.6 + tint + 0.2 * f);
      }
      case 11: { // 丸石
        const row = Math.floor(y / 8);
        const off = (row % 2) * 4;
        if ((x + off) % 8 < 1 || y % 8 < 1) return [0x4a, 0x4d, 0x52];
        const cx = Math.floor((x + off) / 8);
        const tint = CF.hash3(cx, row, t, 9);
        return mix(0x5c5f65, 0x858a90, tint * 0.8 + f * 0.2);
      }
      case 12: { // ガラス：縁を濃く、中は明るく
        if (x < 2 || y < 2 || x > 29 || y > 29) return [0x6fb4d4, 0x6fb4d4, 0x6fb4d4];
        return mix(0xe6f7ff, 0xbfe9ff, f * 0.4);
      }
      case 13: { // 石レンガ：段ごとにずらした目地
        const row = Math.floor(y / 8);
        const off = (row % 2) * 8;
        if (y % 8 === 0 || (x + off) % 16 === 0) return [0x8a8a86, 0x8a8a86, 0x8a8a86];
        return mix(0x9b4f3a, 0xb8664a, f * 0.5 + CF.hash3(Math.floor((x + off) / 16), row, t, 13) * 0.3);
      }
    }
    return [255, 255, 255];
  }

  // size: 16 または 64。16 は粒を入れず、そのまま段差のあるドット絵になる
  CF.buildAtlas = function (size) {
    const T = size;
    const pixel = T <= 16;
    const canvas = document.createElement('canvas');
    canvas.width = COLS * T;
    canvas.height = ROWS * T;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(COLS * T, ROWS * T);
    const data = img.data;
    const stride = COLS * T * 4;

    for (let kind = 0; kind < 3; kind++) {
      for (let id = 1; id <= 13; id++) {
        const t = CF.tileOf(id, kind);
        const ox = (t % COLS) * T, oy = Math.floor(t / COLS) * T;
        for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
          const c = pixel ? base(id, kind, x * 2, y * 2, t) : base(id, kind, x >> 1, y >> 1, t);
          const g = pixel ? 0 : (CF.hash3(x, y, t, 31) - 0.5) * 14;
          const o = (oy + y) * stride + (ox + x) * 4;
          data[o] = c[0] + g; data[o + 1] = c[1] + g; data[o + 2] = c[2] + g; data[o + 3] = 255;
        }
      }
    }

    // 無地タイル（MODのブロック用）
    const bx = (CF.BLANK_TILE % COLS) * T, by = Math.floor(CF.BLANK_TILE / COLS) * T;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const o = (by + y) * stride + (bx + x) * 4;
      data[o] = 255; data[o + 1] = 255; data[o + 2] = 255; data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  };
})();
