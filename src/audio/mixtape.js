// "DRIVE MIX '04": six original songs generated in Web Audio and played through a tape.
// Song data and note generation are pure (tested in node); playback schedules a bar ahead on the audio clock.
import { createRng } from '../core/rng.js';

const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUALITY = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], add9: [0, 4, 7, 14] };
export const CHORD_RE = /^([A-G](?:#|b)?)(maj7|m7|sus2|sus4|add9|m|7)?$/;
/** Can the module voice this chord name? */
export function canVoice(name) { const m = CHORD_RE.exec(name); return !!m && NOTE[m[1]] !== undefined && QUALITY[m[2] || ''] !== undefined; }
export function chordTones(name) {
  const m = CHORD_RE.exec(name);
  if (!m) return [0, 4, 7].map((i) => 60 + i);
  return QUALITY[m[2] || ''].map((i) => 48 + NOTE[m[1]] + i);
}
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// bass: 8 eighth notes per bar; digits are chord degrees (1 root, 3 third, 5 fifth, 8 octave), '.' is a rest.
// lead: 8 eighths; 'x' plays a melody note, '-' holds, '.' rests. Melody notes come from a seeded walk on the chord.
export const SONGS = [
  { title: 'Clocking In', side: 'A', n: 1, bpm: 92, key: 'G', chords: ['G', 'D', 'Em', 'C', 'G', 'D', 'C', 'C'],
    drums: { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, bass: '1.1.5.1.', lead: 'x-x.x-..' },
  { title: 'Route 25', side: 'A', n: 2, bpm: 84, key: 'D', chords: ['D', 'A', 'Bm', 'G'],
    drums: { kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.xxx.x.x.xxx.x.' }, bass: '1..1.5..', lead: 'x--.x-x.' },
  { title: 'Leaf Pile', side: 'A', n: 3, bpm: 76, key: 'C', chords: ['Cmaj7', 'Am7', 'Fmaj7', 'G'],
    drums: { kick: 'x.......x.......', snare: '....x.......x...', hat: 'x...x...x...x...' }, bass: '1...5...', lead: 'x---x-..' },
  { title: 'Hiram Hill', side: 'B', n: 1, bpm: 98, key: 'A', chords: ['A', 'E', 'F#m', 'D', 'A', 'E', 'D', 'E'],
    drums: { kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'xxxxxxxxxxxxxxxx' }, bass: '1.1.1.5.', lead: 'x.x.x-x.' },
  { title: 'Porch Light', side: 'B', n: 2, bpm: 72, key: 'F', chords: ['F', 'Dm7', 'Bb', 'Csus4'],
    drums: { kick: 'x.........x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, bass: '1...3.5.', lead: 'x---..x-' },
  { title: 'Last Run of the Night', side: 'B', n: 3, bpm: 88, key: 'E', chords: ['Em', 'C', 'G', 'D'],
    drums: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xx' }, bass: '1.5.1.8.', lead: 'x.x-..x-' },
];
export const BARS_PER_SONG = 48;
export const barSeconds = (song) => (60 / song.bpm) * 4;
const DRUM_HZ = { kick: 55, snare: 190, hat: 1900 };

/**
 * Notes for one bar, times in seconds from the bar start. Pure and deterministic.
 * Every 8th bar has a drum fill; bars 16 to 23 of each 32 are a softer bridge with no lead.
 * @returns {{t:number, freq:number, dur:number, voice:'pad'|'bass'|'lead'|'kick'|'snare'|'hat', vel:number}[]}
 */
export function barNotes(song, bar) {
  const out = [];
  const beat = 60 / song.bpm, step = beat / 4, eighth = beat / 2;
  const name = song.chords[((bar % song.chords.length) + song.chords.length) % song.chords.length];
  const tones = chordTones(name);
  const bridge = bar % 32 >= 16 && bar % 32 < 24;
  const fill = bar % 8 === 7;
  // pad: the chord, held, an octave up
  for (const m of tones.slice(0, 4)) out.push({ t: 0, freq: hz(m + 12), dur: barSeconds(song) * 0.98, voice: 'pad', vel: bridge ? 0.7 : 0.55 });
  // bass
  [...song.bass].forEach((c, i) => {
    if (c === '.') return;
    const deg = { 1: 0, 3: tones[1] - tones[0], 5: tones[2] - tones[0], 8: 12 }[c] ?? 0;
    out.push({ t: i * eighth, freq: hz(tones[0] - 12 + deg), dur: eighth * 0.9, voice: 'bass', vel: 0.8 });
  });
  // drums
  for (const v of ['kick', 'snare', 'hat']) {
    let pat = song.drums[v];
    if (fill && v === 'snare') pat = pat.slice(0, 12) + 'xxxx';
    if (bridge && v === 'hat') pat = pat.replace(/x/g, (m, i) => (i % 4 === 0 ? 'x' : '.'));
    [...pat].forEach((c, i) => { if (c === 'x') out.push({ t: i * step, freq: DRUM_HZ[v], dur: v === 'kick' ? 0.25 : v === 'snare' ? 0.15 : 0.05, voice: v, vel: v === 'hat' ? 0.5 : 1 }); });
  }
  // lead: a seeded walk over the chord and the major pentatonic of the key
  if (!bridge) {
    const rng = createRng((song.n + (song.side === 'B' ? 10 : 0)) * 1000 + (bar % 16));
    const keyRoot = 60 + NOTE[song.key];
    const scale = [0, 2, 4, 7, 9, 12, 14, 16].map((i) => keyRoot + i);
    let idx = rng.int(0, 4);
    const lead = [...song.lead];
    for (let i = 0; i < lead.length; i++) {
      if (lead[i] !== 'x') continue;
      let len = 1; while (lead[i + len] === '-') len++;
      idx = Math.max(0, Math.min(scale.length - 1, idx + rng.pick([-2, -1, -1, 0, 1, 1, 2])));
      let m = scale[idx];
      if (i === 0) { const ct = tones.map((x) => x + 24).filter((x) => x >= keyRoot && x <= keyRoot + 16); if (ct.length) m = ct[rng.int(0, ct.length - 1)]; }
      out.push({ t: i * eighth, freq: hz(m), dur: len * eighth * 0.95, voice: 'lead', vel: 0.6 });
    }
  }
  return out;
}

export const nowPlaying = (song) => `Now playing: Side ${song.side}, ${song.n}, ${song.title}`;

/**
 * The tape deck. out is the destination node (the music gain lives inside, after the tape colour).
 * @returns {{play():void, stop():void, next():void, tick():void, state:string, setVolume(v:number):void, setHiss(on:boolean):void, output:AudioNode, song:object}}
 */
export function createTape(ctx, out, { onCaption = () => {} } = {}) {
  const vol = ctx.createGain(); vol.gain.value = 0.4;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000; lp.Q.value = 0.5;
  const sat = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6); }
  sat.curve = curve;
  const bus = ctx.createGain(); bus.gain.value = 0.32;
  bus.connect(sat); sat.connect(lp); lp.connect(vol); vol.connect(out);
  // wow (0.5 Hz) and flutter (7 Hz) wobble every oscillator's detune
  const wow = ctx.createOscillator(); wow.frequency.value = 0.5; const wowG = ctx.createGain(); wowG.gain.value = 9; wow.connect(wowG); wow.start();
  const flut = ctx.createOscillator(); flut.frequency.value = 7; const flutG = ctx.createGain(); flutG.gain.value = 3; flut.connect(flutG); flut.start();
  // hiss at about -42 dB, after the volume so it follows the music level
  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0); let seed = 12345;
  for (let i = 0; i < nd.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; nd[i] = (seed / 0x7fffffff) * 2 - 1; }
  const hissSrc = ctx.createBufferSource(); hissSrc.buffer = noiseBuf; hissSrc.loop = true;
  const hissHp = ctx.createBiquadFilter(); hissHp.type = 'highpass'; hissHp.frequency.value = 3500;
  const hissG = ctx.createGain(); hissG.gain.value = 0;
  hissSrc.connect(hissHp); hissHp.connect(hissG); hissG.connect(vol); hissSrc.start();
  let hissOn = true;
  const HISS = 0.008 / 0.32;

  let songIdx = 0, bar = 0, nextBarAt = 0, state = 'stop', gapUntil = 0;
  const live = new Set();

  function voice(n, at) {
    const g = ctx.createGain();
    const end = at + n.dur;
    g.connect(bus);
    const env = (a, peak, rel) => { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.setTargetAtTime(0, Math.max(at + a, end - rel), rel / 3); };
    const osc = (type, f, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; wowG.connect(o.detune); flutG.connect(o.detune); o.start(at); o.stop(end + 0.3); live.add(o); o.onended = () => { live.delete(o); try { wowG.disconnect(o.detune); flutG.disconnect(o.detune); } catch { /* already gone */ } }; return o; };
    const noise = (dur) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.start(at, Math.random() * 1.5, dur + 0.05); live.add(s); s.onended = () => live.delete(s); return s; };
    if (n.voice === 'pad') {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1100; f.connect(g);
      osc('sawtooth', n.freq, -6).connect(f); osc('triangle', n.freq, 5).connect(f);
      env(0.4, 0.05 * n.vel, 0.6);
    } else if (n.voice === 'bass') {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.connect(g);
      osc('triangle', n.freq).connect(f); osc('square', n.freq, 2).connect(f);
      env(0.01, 0.22 * n.vel, 0.08);
    } else if (n.voice === 'lead') {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400; f.connect(g);
      const o = osc('square', n.freq); o.connect(f);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.value = 6; vib.connect(vg); vg.connect(o.detune); vib.start(at); vib.stop(end + 0.3);
      env(0.03, 0.07 * n.vel, 0.12);
    } else if (n.voice === 'kick') {
      const o = osc('sine', 120); o.frequency.setValueAtTime(130, at); o.frequency.exponentialRampToValueAtTime(n.freq * 0.8, at + 0.12); o.connect(g);
      g.gain.setValueAtTime(0.5, at); g.gain.exponentialRampToValueAtTime(0.001, at + n.dur);
    } else if (n.voice === 'snare') {
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8; f.connect(g);
      noise(n.dur).connect(f); osc('triangle', n.freq).connect(g);
      g.gain.setValueAtTime(0.18 * n.vel, at); g.gain.exponentialRampToValueAtTime(0.001, at + n.dur);
    } else if (n.voice === 'hat') {
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; f.connect(g);
      noise(n.dur).connect(f);
      g.gain.setValueAtTime(0.06 * n.vel, at); g.gain.exponentialRampToValueAtTime(0.001, at + n.dur);
    }
  }
  function clunk(at, pitch = 90) {
    const g = ctx.createGain(); g.connect(out);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(g);
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.start(at, 0, 0.08); s.connect(f);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(pitch, at); o.frequency.exponentialRampToValueAtTime(40, at + 0.08); o.connect(g); o.start(at); o.stop(at + 0.1);
    g.gain.setValueAtTime(0.16, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.1);
  }
  function whirr(at, dur) {
    const g = ctx.createGain(); g.connect(out);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(600, at); f.frequency.linearRampToValueAtTime(2400, at + dur); f.connect(g);
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(at); s.stop(at + dur); s.connect(f);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.1); g.gain.linearRampToValueAtTime(0, at + dur);
  }
  const silenceNow = () => { for (const n of live) { try { n.stop(); } catch { /* not started */ } } live.clear(); };
  const song = () => SONGS[songIdx];

  function tick() {
    if (state !== 'play') return;
    const now = ctx.currentTime;
    if (now < gapUntil) return;
    while (nextBarAt < now + 0.35) {
      if (nextBarAt < now - 0.5) nextBarAt = now + 0.05; // came back from a pause: never pile up old bars
      for (const n of barNotes(song(), bar)) voice(n, nextBarAt + n.t);
      nextBarAt += barSeconds(song());
      bar++;
      if (bar >= BARS_PER_SONG) { // the song ends; a little tape gap, then the next
        bar = 0; songIdx = (songIdx + 1) % SONGS.length;
        gapUntil = nextBarAt + 1.5; nextBarAt = gapUntil;
        const s = song();
        setTimeout(() => { if (state === 'play') onCaption(s.n === 1 && s.side === 'B' ? `[Tape flips to side B] ${nowPlaying(s)}` : nowPlaying(s)); }, Math.max(0, (gapUntil - now) * 1000));
        break;
      }
    }
  }
  const api = {
    get state() { return ctx.state !== 'running' && state === 'play' ? 'nosound' : state; },
    get song() { return song(); },
    output: vol,
    play({ quiet = false } = {}) {
      if (state === 'play') return;
      state = 'play';
      const at = ctx.currentTime + 0.02;
      clunk(at);
      hissG.gain.setTargetAtTime(hissOn ? HISS : 0, at, 0.05);
      nextBarAt = at + 0.35; gapUntil = 0;
      if (!quiet) onCaption('[Tape clunks in]');
      onCaption(nowPlaying(song()));
      tick();
    },
    stop() {
      if (state === 'stop') return;
      state = 'stop';
      silenceNow();
      const at = ctx.currentTime + 0.01;
      clunk(at, 70);
      hissG.gain.setTargetAtTime(0, at, 0.03);
      onCaption('[Tape clunks out]');
    },
    next() {
      const wasPlaying = state === 'play';
      silenceNow();
      const at = ctx.currentTime + 0.01;
      whirr(at, 0.9);
      onCaption('[Tape whirrs ahead]');
      songIdx = (songIdx + 1) % SONGS.length; bar = 0;
      if (wasPlaying) { state = 'ff'; setTimeout(() => { if (state === 'ff') { state = 'stop'; api.play({ quiet: true }); } }, 900); }
    },
    tick,
    setVolume(v) { vol.gain.setTargetAtTime(Math.max(0, Math.min(1, v)), ctx.currentTime, 0.05); },
    setHiss(on) { hissOn = !!on; hissG.gain.setTargetAtTime(hissOn && state === 'play' ? HISS : 0, ctx.currentTime, 0.05); },
    pause() { if (state === 'play' || state === 'ff') { silenceNow(); state = 'paused'; hissG.gain.setTargetAtTime(0, ctx.currentTime, 0.03); } },
    resume() { if (state === 'paused') { state = 'play'; nextBarAt = ctx.currentTime + 0.1; hissG.gain.setTargetAtTime(hissOn ? HISS : 0, ctx.currentTime, 0.05); tick(); } },
  };
  return api;
}
