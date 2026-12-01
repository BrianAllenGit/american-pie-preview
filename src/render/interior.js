// The old car from the driver's seat: bench seat, wood-grain dash, a wheel that turns, needles, a dash clock,
// the cassette deck, a column shifter, a low-res rear-view mirror and two headlights.
// The rig sits at the car's pose; the camera is its child at the driver's eye, so head sway moves the eye
// relative to the dash, which is what makes weight readable.
import * as THREE from '../three.js';
import { retroMaterial } from './retro.js';
import { makeCanvasTexture } from './textures.js';
import { mph } from '../sim/car.js';

export const EYE = { x: -0.38, y: 1.18, z: 0.05 }; // driver sits left of the car's centre line
const SWAY = { omega: 6.5, zeta: 0.82, pitchPerAccel: 0.0055, latPerAccel: 0.011, rollPerAccel: 0.0035, bobAmp: 0.0055, maxPitch: 0.05, maxLat: 0.06, maxRoll: 0.03 };
const ZERO = { x: 0, y: 0, z: 0, roll: 0, pitch: 0, vx: 0, vz: 0, vr: 0, vp: 0, phase: 0 };

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Spring-damped head motion. x: lateral metres, y: bob metres, z: fore-aft metres, roll and pitch in radians.
 * Pure: give it the last result and the car's accelerations.
 */
export function headSway(prev, { accel = 0, yawRate = 0, speed = 0 }, dt, reduced) {
  if (reduced) return { ...ZERO };
  const p = { ...ZERO, ...(prev || {}) };
  dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
  if (dt === 0) return p;
  const a = clamp(Number.isFinite(accel) ? accel : 0, -9, 9);
  const v = Math.abs(Number.isFinite(speed) ? speed : 0);
  const lat = clamp((Number.isFinite(yawRate) ? yawRate : 0) * v, -9, 9);
  const { omega: w, zeta: z } = SWAY;
  // targets: braking pitches the head forward and down, a right turn pushes it left and rolls the world a touch
  const tp = clamp(-a * SWAY.pitchPerAccel, -SWAY.maxPitch, SWAY.maxPitch);
  const tz = -tp * 0.6;
  const tx = clamp(-lat * SWAY.latPerAccel, -SWAY.maxLat, SWAY.maxLat);
  const tr = clamp(lat * SWAY.rollPerAccel, -SWAY.maxRoll, SWAY.maxRoll);
  const spring = (x, vx, t) => { const acc = w * w * (t - x) - 2 * z * w * vx; const nv = vx + acc * dt; return [x + nv * dt, nv]; };
  [p.pitch, p.vp] = spring(p.pitch, p.vp, tp);
  [p.x, p.vx] = spring(p.x, p.vx, tx);
  [p.roll, p.vr] = spring(p.roll, p.vr, tr);
  p.z = p.z + (tz - p.z) * Math.min(1, dt * 8);
  // gentle road bob that grows with speed, never above 2 cm
  p.phase = (p.phase + dt * (1.2 + v * 0.18) * Math.PI * 2) % (Math.PI * 2);
  const amp = SWAY.bobAmp * Math.min(1, v / 8);
  p.y = Math.sin(p.phase) * amp + Math.sin(p.phase * 0.37 + 1.3) * amp * 0.5;
  return p;
}

// A canvas texture that can be redrawn (clock, tape label). In node it is a placeholder and redraw is a no-op.
function liveTexture(w, h, draw) {
  let ctx = null;
  const tex = makeCanvasTexture(w, h, (c) => { ctx = c; draw(c, w, h); });
  return { tex, redraw(fn) { if (!ctx) return; fn(ctx, w, h); tex.needsUpdate = true; } };
}

function woodTexture() {
  return makeCanvasTexture(64, 16, (ctx, w, h) => {
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y++) { ctx.fillStyle = `rgba(${y % 3 ? 120 : 40},${y % 3 ? 76 : 24},${y % 3 ? 44 : 12},0.35)`; ctx.fillRect(0, y, w, 1); }
    ctx.fillStyle = 'rgba(30,16,8,0.5)'; for (let x = 4; x < w; x += 11) ctx.fillRect(x, 0, 1, h);
  }, { repeat: true });
}
function dialTexture(kind) {
  return makeCanvasTexture(128, 128, (ctx, w) => {
    ctx.fillStyle = '#16130f'; ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f0e0b8'; ctx.fillStyle = '#f0e0b8'; ctx.lineWidth = 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '16px VT323, monospace';
    if (kind === 'speed') {
      for (let m = 0; m <= 85; m += 5) {
        const a = (-120 + (m / 85) * 240) * Math.PI / 180;
        const r0 = m % 10 ? 50 : 44;
        ctx.beginPath(); ctx.moveTo(64 + Math.sin(a) * r0, 64 - Math.cos(a) * r0); ctx.lineTo(64 + Math.sin(a) * 56, 64 - Math.cos(a) * 56); ctx.stroke();
        if (m % 20 === 0) ctx.fillText(String(m), 64 + Math.sin(a) * 33, 64 - Math.cos(a) * 33);
      }
      ctx.fillText('MPH', 64, 92);
    } else {
      ctx.fillText('E', 30, 74); ctx.fillText('F', 98, 74); ctx.fillText('FUEL', 64, 96);
      for (let k = 0; k <= 4; k++) { const a = (-60 + k * 30) * Math.PI / 180; ctx.beginPath(); ctx.moveTo(64 + Math.sin(a) * 46, 70 - Math.cos(a) * 46); ctx.lineTo(64 + Math.sin(a) * 54, 70 - Math.cos(a) * 54); ctx.stroke(); }
    }
    void w;
  });
}

export function createInterior(camera) {
  const group = new THREE.Group();
  group.name = 'car';
  camera.position.set(EYE.x, EYE.y, EYE.z);
  camera.rotation.order = 'YXZ';
  group.add(camera);
  const parts = {};
  const M = (geo, mat, x, y, z, name) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.name = name; group.add(m); parts[name] = m; return m; };
  const tan = retroMaterial({ color: 0xb89a70 }), tanDark = retroMaterial({ color: 0x8a7050 }), black = retroMaterial({ color: 0x1c1a18 });
  const body = retroMaterial({ color: 0x7a5a3a }); // faded brown paint
  const wood = retroMaterial({ map: woodTexture(), color: 0xffffff });
  const chrome = retroMaterial({ color: 0xc8c8c8 });

  // Body shell seen from inside: hood, windshield frame, roof edge, doors, bench seat
  const hood = M(new THREE.BoxGeometry(1.75, 0.06, 1.7), body, 0, 0.9, -1.75, 'hood');
  hood.rotation.x = 0.05;
  M(new THREE.BoxGeometry(1.9, 0.14, 0.4), wood, 0, 0.92, -0.78, 'dash');
  M(new THREE.BoxGeometry(1.9, 0.3, 0.4), tanDark, 0, 0.7, -0.74, 'dash-lower');
  M(new THREE.BoxGeometry(0.38, 0.025, 0.12), black, EYE.x, 1.0, -0.62, 'cluster-hood');
  const pillarGeo = new THREE.BoxGeometry(0.07, 0.75, 0.07);
  const pl = M(pillarGeo, tanDark, -0.86, 1.3, -0.6, 'pillar-left'); pl.rotation.x = -0.55; pl.rotation.z = 0.08;
  const pr = M(pillarGeo, tanDark, 0.86, 1.3, -0.6, 'pillar-right'); pr.rotation.x = -0.55; pr.rotation.z = -0.08;
  M(new THREE.BoxGeometry(1.9, 0.08, 0.5), tan, 0, 1.62, -0.15, 'headliner');
  M(new THREE.BoxGeometry(0.08, 0.55, 1.6), tan, -0.92, 0.82, 0.1, 'door-left');
  M(new THREE.BoxGeometry(0.08, 0.55, 1.6), tan, 0.92, 0.82, 0.1, 'door-right');
  M(new THREE.BoxGeometry(1.8, 0.16, 0.6), tan, 0, 0.52, 0.25, 'bench');
  M(new THREE.BoxGeometry(1.8, 0.6, 0.14), tan, 0, 0.85, 0.58, 'bench-back');

  // Steering wheel on a column; it turns 8 times the front-wheel angle
  const wheel = new THREE.Group(); wheel.name = 'wheel';
  wheel.position.set(EYE.x, 0.86, -0.5); wheel.rotation.x = -0.42;
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 5, 18), black));
  for (const a of [0, 2.1, -2.1]) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.012), chrome); sp.position.set(Math.sin(a) * 0.09, -Math.cos(a) * 0.09, 0); sp.rotation.z = -a; wheel.add(sp); }
  wheel.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8).rotateX(Math.PI / 2), black));
  const spin = new THREE.Group(); spin.name = 'wheel-spin';
  spin.add(...wheel.children.splice(0));
  wheel.add(spin);
  group.add(wheel); parts.wheel = spin;
  M(new THREE.CylinderGeometry(0.03, 0.035, 0.3, 6), black, EYE.x, 0.82, -0.62, 'column').rotation.x = 1.15;
  // shifter on the column, with a P R N D 2 1 strip
  const lever = M(new THREE.BoxGeometry(0.16, 0.015, 0.015), chrome, EYE.x + 0.16, 0.86, -0.56, 'shifter');
  lever.rotation.z = -0.4;
  const prnd = liveTexture(96, 16, (ctx, w, h) => drawPRND(ctx, w, h, 'D'));
  M(new THREE.PlaneGeometry(0.16, 0.026), new THREE.MeshBasicMaterial({ map: prnd.tex }), EYE.x, 0.94, -0.585, 'prnd').rotation.x = -0.3;

  // Gauges
  const glowMat = (tex) => new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffb050, emissiveMap: tex, emissiveIntensity: 0.15 });
  const speedMat = glowMat(dialTexture('speed')), fuelMat = glowMat(dialTexture('fuel'));
  const speedo = M(new THREE.CircleGeometry(0.07, 20), speedMat, EYE.x - 0.08, 0.925, -0.574, 'speedometer'); speedo.rotation.x = -0.12;
  const fuelG = M(new THREE.CircleGeometry(0.045, 16), fuelMat, EYE.x + 0.1, 0.93, -0.574, 'fuel-gauge'); fuelG.rotation.x = -0.12;
  const needleMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a });
  const sNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.06, 0.002).translate(0, 0.028, 0.002), needleMat); speedo.add(sNeedle); parts.speedNeedle = sNeedle;
  const fNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.04, 0.002).translate(0, 0.018, 0.002), needleMat); fNeedle.position.y = -0.006; fuelG.add(fNeedle); parts.fuelNeedle = fNeedle;
  // Dash clock
  const clock = liveTexture(64, 20, (ctx, w, h) => drawLcd(ctx, w, h, '4:00'));
  M(new THREE.PlaneGeometry(0.1, 0.032), new THREE.MeshBasicMaterial({ map: clock.tex }), -0.06, 0.995, -0.64, 'clock').rotation.x = -0.3;
  // Cassette deck in the centre of the dash
  const deck = M(new THREE.BoxGeometry(0.3, 0.09, 0.05), black, -0.02, 0.93, -0.58, 'deck'); deck.rotation.x = -0.1;
  const tape = liveTexture(128, 32, (ctx, w, h) => drawTape(ctx, w, h, "DRIVE MIX '04", 'stop'));
  const tapeFace = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), new THREE.MeshBasicMaterial({ map: tape.tex })); tapeFace.position.set(-0.02, 0.005, 0.026); deck.add(tapeFace);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.016), chrome); b.position.set(0.1 + (i % 2) * 0.028, 0.018 - Math.floor(i / 2) * 0.024, 0.03); deck.add(b); }
  const playLight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial({ color: 0x203020 })); playLight.position.set(0.13, -0.03, 0.03); deck.add(playLight); parts.playLight = playLight;

  // Rear-view mirror fed by a second, tiny camera
  const mirrorTarget = new THREE.WebGLRenderTarget(128, 48, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const mirrorCam = new THREE.PerspectiveCamera(38, 128 / 48, 0.5, 3500);
  mirrorCam.position.set(0, 1.3, 0.4); mirrorCam.rotation.y = Math.PI; group.add(mirrorCam);
  mirrorCam.aspect = 0.12 / 0.042; mirrorCam.updateProjectionMatrix();
  // Housing, glass and stalk share one rig so they sit off the windshield top, turned toward the driver's eye
  const mirrorRig = new THREE.Group(); mirrorRig.name = 'mirror-rig';
  mirrorRig.position.set(-0.2, 1.33, -0.62); mirrorRig.rotation.y = -0.27; group.add(mirrorRig); // faces the eye at x=-0.38
  parts['mirror-rig'] = mirrorRig;
  const plastic = retroMaterial({ color: 0x3a3733 });
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.058, 0.025), plastic); housing.name = 'mirror-frame'; mirrorRig.add(housing); parts['mirror-frame'] = housing;
  const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.05, 0.014), plastic); stalk.position.set(0.02, 0.05, -0.005); mirrorRig.add(stalk);
  // colour above 1 lifts the dusk rear view a little so shapes read
  const mirrorMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.042), new THREE.MeshBasicMaterial({ map: mirrorTarget.texture, color: new THREE.Color(1.5, 1.5, 1.5) }));
  mirrorMesh.name = 'mirror'; mirrorMesh.position.z = 0.014; mirrorMesh.scale.x = -1; // a mirror flips left and right
  mirrorRig.add(mirrorMesh); parts.mirror = mirrorMesh;

  // Headlights
  const lights = [-0.6, 0.6].map((x) => {
    const s = new THREE.SpotLight(0xfff0d0, 0, 70, 0.5, 0.6, 1.2);
    s.position.set(x, 0.8, -2.4);
    const t = new THREE.Object3D(); t.position.set(x * 1.4, 0, -22); group.add(t);
    s.target = t; group.add(s);
    return s;
  });
  parts.headlights = lights;

  let sway = { ...ZERO };
  let look = 0;
  let lastClock = '', lastTape = '', lastGear = '';
  return {
    group, parts, mirror: { camera: mirrorCam, target: mirrorTarget, mesh: mirrorMesh },
    get sway() { return sway; },
    /** Place the rig at the car and move the eye. input.lookX turns the head (Q and E). */
    update(car, input, dt, { reduced = false, dark = false, headlights = true } = {}) {
      group.position.set(car.x, 0, car.z);
      group.rotation.y = -car.heading;
      sway = headSway(sway, car, dt, reduced);
      const lookTarget = clamp(Number(input && input.lookX) || 0, -1, 1) * 1.25;
      look += (lookTarget - look) * Math.min(1, dt * 7);
      camera.position.set(EYE.x + sway.x, EYE.y + sway.y, EYE.z + sway.z);
      camera.rotation.set(-0.09 - sway.pitch, -look, sway.roll);
      spin.rotation.z = -car.steer * 8;
      sNeedle.rotation.z = -((-120 + (Math.min(85, mph(car.speed)) / 85) * 240) * Math.PI) / 180;
      fNeedle.rotation.z = -((-60 + (car.fuel / 14) * 120) * Math.PI) / 180;
      speedMat.emissiveIntensity = fuelMat.emissiveIntensity = dark ? 0.9 : 0.12;
      for (const l of lights) l.intensity = dark && headlights ? 70 : 0;
      if (car.gear !== lastGear) { lastGear = car.gear; prnd.redraw((c, w, h) => drawPRND(c, w, h, car.gear)); lever.rotation.z = car.gear === 'R' ? -0.1 : -0.4; }
    },
    setTape({ label = "DRIVE MIX '04", state = 'stop' } = {}) {
      const k = `${label}|${state}`;
      if (k === lastTape) return; lastTape = k;
      tape.redraw((c, w, h) => drawTape(c, w, h, label, state));
      playLight.material.color.set(state === 'play' ? 0x40ff60 : state === 'ff' ? 0xffb030 : state === 'nosound' ? 0xff3020 : 0x203020);
    },
    setClock(text) { if (text === lastClock) return; lastClock = text; clock.redraw((c, w, h) => drawLcd(c, w, h, text)); },
  };
}

function drawLcd(ctx, w, h, text) {
  ctx.fillStyle = '#0d1a10'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#7dff8a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${h - 2}px VT323, monospace`;
  ctx.fillText(String(text), w / 2, h / 2 + 1);
}
function drawTape(ctx, w, h, label, state) {
  ctx.fillStyle = '#2a2622'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f3e9d2'; ctx.fillRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = '#c8312a'; ctx.fillRect(4, 4, w - 8, 4);
  ctx.fillStyle = '#14110f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '15px VT323, monospace';
  ctx.fillText(state === 'nosound' ? 'NO SOUND' : String(label), w / 2, h / 2 + 2);
}
function drawPRND(ctx, w, h, gear) {
  ctx.fillStyle = '#14110f'; ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${h - 2}px VT323, monospace`;
  'PRND21'.split('').forEach((g, i) => { ctx.fillStyle = g === gear ? '#ff8a3a' : '#8a7a60'; ctx.fillText(g, 8 + i * 16, h / 2 + 1); });
}
