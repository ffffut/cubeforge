// 効果音：Web Audio で合成する（音声ファイルは使わない）
(function () {
  const CF = window.CF;
  let ctx = null, master = null;

  // ブラウザは最初の操作の後でないと音を出せないため、開始ボタンなどから呼ぶ
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        master = ctx.createGain();
        master.connect(ctx.destination);
      } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* 無視 */ } }
    CF.updateVolume();
    return ctx;
  }
  CF.unlockAudio = ensure;

  CF.updateVolume = function () {
    if (!master) return;
    master.gain.value = CF.settings.sound ? CF.settings.volume * 0.6 : 0;
  };

  function tone(freq, dur, type, vol, slideTo) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function burst(dur, vol, cutoff) {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
  }

  CF.sfx = function (name) {
    if (!CF.settings.sound) return;
    if (!ensure()) return;
    switch (name) {
      case 'break': burst(0.14, 0.5, 900); tone(160, 0.1, 'square', 0.12, 90); break;
      case 'place': tone(190, 0.08, 'square', 0.2, 120); break;
      case 'step':  burst(0.05, 0.12, 400); break;
      case 'jump':  tone(300, 0.12, 'triangle', 0.2, 600); break;
      case 'hurt':  tone(420, 0.3, 'sawtooth', 0.25, 140); break;
      case 'ui':    tone(660, 0.05, 'sine', 0.15); break;
    }
  };
})();
