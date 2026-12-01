// Procedural car sounds. All soft: a compressor before the output keeps peaks under -6 dBFS.
export function createSfx(ctx, out) {
  const master = ctx.createGain(); master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.005; comp.release.value = 0.15;
  const ceiling = ctx.createGain(); ceiling.gain.value = 0.5; // -6 dB after the compressor
  master.connect(comp); comp.connect(ceiling); ceiling.connect(out);
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0); let s = 777;
  for (let i = 0; i < nd.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; nd[i] = (s / 0x7fffffff) * 2 - 1; }
  const loopNoise = () => { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.start(); return n; };

  // Engine: a six-cylinder hum. Firing frequency = rpm / 60 * 3, plus a sub, through a throttle-opened filter.
  const eF = ctx.createBiquadFilter(); eF.type = 'lowpass'; eF.frequency.value = 300; eF.Q.value = 2;
  const eG = ctx.createGain(); eG.gain.value = 0;
  const e1 = ctx.createOscillator(); e1.type = 'sawtooth';
  const e2 = ctx.createOscillator(); e2.type = 'square';
  const e3 = ctx.createOscillator(); e3.type = 'triangle';
  const e2g = ctx.createGain(); e2g.gain.value = 0.35;
  e1.connect(eF); e2.connect(e2g); e2g.connect(eF); e3.connect(eF);
  const rumble = loopNoise(); const rF = ctx.createBiquadFilter(); rF.type = 'lowpass'; rF.frequency.value = 160; const rG = ctx.createGain(); rG.gain.value = 0.25;
  rumble.connect(rF); rF.connect(rG); rG.connect(eF);
  eF.connect(eG); eG.connect(master);
  e1.start(); e2.start(); e3.start();

  // Tires: a soft road hum, louder and rougher on grass
  const tN = loopNoise(); const tF = ctx.createBiquadFilter(); tF.type = 'bandpass'; tF.frequency.value = 220; tF.Q.value = 0.7;
  const tG = ctx.createGain(); tG.gain.value = 0; tN.connect(tF); tF.connect(tG); tG.connect(master);

  // Horn: two tones a third apart, mellow
  const hG = ctx.createGain(); hG.gain.value = 0;
  const hF = ctx.createBiquadFilter(); hF.type = 'lowpass'; hF.frequency.value = 1400;
  for (const f of [392, 494]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(hF); o.start(); }
  hF.connect(hG); hG.connect(master);

  const blip = (fn) => { const at = ctx.currentTime + 0.01; const g = ctx.createGain(); g.connect(master); fn(at, g); };
  const bell = (at, g, freqs, peak, decay) => {
    g.gain.setValueAtTime(peak, at); g.gain.exponentialRampToValueAtTime(0.0005, at + decay);
    for (const f of freqs) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(at); o.stop(at + decay); }
  };
  return {
    engine(rpm, throttle, on = true) {
      const t = ctx.currentTime, f0 = Math.max(20, (rpm / 60) * 3);
      e1.frequency.setTargetAtTime(f0, t, 0.05); e2.frequency.setTargetAtTime(f0 / 2, t, 0.05); e3.frequency.setTargetAtTime(f0 * 2.01, t, 0.05);
      eF.frequency.setTargetAtTime(260 + throttle * 900 + rpm * 0.08, t, 0.08);
      eG.gain.setTargetAtTime(on ? 0.11 + throttle * 0.07 : 0, t, 0.1);
    },
    tires(surface, speed) {
      const t = ctx.currentTime, v = Math.min(1, Math.abs(speed) / 27);
      tF.frequency.setTargetAtTime(surface === 'grass' ? 480 : 180 + v * 200, t, 0.1);
      tG.gain.setTargetAtTime(surface === 'grass' ? 0.05 + v * 0.35 : v * 0.06, t, 0.1);
    },
    horn(on) { hG.gain.setTargetAtTime(on ? 0.09 : 0, ctx.currentTime, 0.02); },
    door() { blip((at, g) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; f.connect(g); const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.start(at, 0, 0.15); n.connect(f); const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(45, at + 0.15); o.connect(g); o.start(at); o.stop(at + 0.2); g.gain.setValueAtTime(0.35, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.2); }); },
    step(hard = false) { blip((at, g) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hard ? 700 : 320; f.connect(g); const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.start(at, Math.random() * 0.5, 0.06); n.connect(f); g.gain.setValueAtTime(hard ? 0.09 : 0.06, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.08); }); },
    ding() { blip((at, g) => bell(at, g, [1320, 2650], 0.12, 1.2)); },
    register() { blip((at, g) => { bell(at, g, [1760, 2349], 0.08, 0.6); bell(at + 0.12, g, [2093], 0.06, 0.8); }); },
    sputter() { blip((at, g) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.connect(g); for (let i = 0; i < 4; i++) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.start(at + i * 0.22, 0, 0.09); n.connect(f); } g.gain.setValueAtTime(0.3, at); g.gain.linearRampToValueAtTime(0, at + 1.0); }); },
    setVolume(v) { master.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.05); },
    silence() { eG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); tG.gain.setTargetAtTime(0, ctx.currentTime, 0.05); hG.gain.setTargetAtTime(0, ctx.currentTime, 0.02); },
  };
}
