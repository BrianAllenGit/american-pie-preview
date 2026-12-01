// Tired teenagers, built from boxes and capsules: slumped shoulders, half-shut eyes, flannel or a band tee.
import * as THREE from '../three.js';
import { retroMaterial } from './retro.js';
export { COWORKER_NAME, COWORKER_LINES, CUSTOMER_LINES } from '../game/lines.js';

const SKIN = [0xe0b48f, 0xc68f63, 0x8d5a3b, 0xf0c9a6, 0xa86d47];
const HAIR = [0x2b1d14, 0x5a3a1e, 0x9a6b2f, 0x1a1a1a, 0xc9a25a];
const FLANNEL = [0x8a2b23, 0x2f4f3a, 0x3b4a6b, 0x6b4a2b, 0x7a3352];
const TEE = [0x222222, 0x3c3c46, 0x5b2a2a, 0x2a3f2a];
const JEANS = [0x3a4a6a, 0x2f3a52, 0x4b5670];
const CAP = [0x1f3a6b, 0x7a1f1f, 0x2b2b2b];

const mats = new Map();
const mat = (c) => { if (!mats.has(c)) mats.set(c, retroMaterial({ color: c })); return mats.get(c); };
function box(w, h, d, color, x, y, z, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z); if (name) m.name = name; return m;
}
function limb(r, len, color, x, y, z, name) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 2, 6), mat(color));
  m.position.set(x, y, z); if (name) m.name = name; return m;
}

/** @param {{next():number, int(lo:number, hi:number):number, pick(a:any[]):any}} rng */
export function makeTeen(rng, { role = 'customer' } = {}) {
  const g = new THREE.Group();
  g.name = `teen-${role}`;
  const skin = rng.pick(SKIN), hair = rng.pick(HAIR);
  const top = role === 'coworker' || rng.next() < 0.5 ? rng.pick(FLANNEL) : rng.pick(TEE);
  const legs = rng.pick(JEANS);
  const colors = [skin, hair, top, legs];
  g.add(limb(0.09, 0.7, legs, -0.11, 0.45, 0, 'legL'), limb(0.09, 0.7, legs, 0.11, 0.45, 0, 'legR'));
  const body = new THREE.Group(); body.name = 'body'; body.position.y = 0.95; g.add(body);
  body.add(box(0.44, 0.58, 0.24, top, 0, 0.3, 0, 'torso'));
  // slumped: shoulders forward and down, arms hanging
  const shoulders = new THREE.Group(); shoulders.name = 'shoulders'; shoulders.position.set(0, 0.52, 0.03); shoulders.rotation.x = 0.22; body.add(shoulders);
  shoulders.add(limb(0.07, 0.5, top, -0.28, -0.3, 0, 'armL'), limb(0.07, 0.5, top, 0.28, -0.3, 0, 'armR'));
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 0.78, 0.06); head.rotation.x = 0.18; body.add(head);
  head.add(box(0.26, 0.3, 0.26, skin, 0, 0, 0, 'face'));
  // half-shut eyes: dark eye with a skin-colored lid over the top half
  for (const s of [-1, 1]) {
    head.add(box(0.05, 0.03, 0.01, 0x1a1410, s * 0.06, 0.02, 0.131, 'eye'));
    head.add(box(0.06, 0.025, 0.012, skin, s * 0.06, 0.038, 0.133, 'lid'));
  }
  const mouth = box(0.07, 0.015, 0.01, 0x5a2a22, 0, -0.08, 0.131, 'mouth'); head.add(mouth);
  if (rng.next() < 0.5) {
    const cap = rng.pick(CAP); colors.push(cap);
    head.add(box(0.28, 0.08, 0.28, cap, 0, 0.17, 0, 'cap'), box(0.18, 0.02, 0.12, cap, 0, 0.14, -0.18, 'brim')); // backwards cap
  } else {
    head.add(box(0.29, 0.09, 0.29, hair, 0, 0.16, -0.01, 'hair'));
    for (let i = 0; i < 4; i++) head.add(box(0.06, 0.05, 0.06, hair, (rng.next() - 0.5) * 0.24, 0.2 + rng.next() * 0.04, (rng.next() - 0.5) * 0.2, 'tuft'));
  }
  if (role === 'coworker') { body.add(box(0.36, 0.5, 0.02, 0xece4d4, 0, 0.18, 0.13, 'apron')); colors.push(0xece4d4); }
  else if (rng.next() < 0.4) { body.add(box(0.2, 0.12, 0.01, 0xd8c8a0, 0, 0.36, 0.125, 'band-logo')); colors.push(0xd8c8a0); }

  const sway = 0.5 + rng.next() * 0.3;
  let nextYawn = rng.int(8, 14), yawnStart = -10;
  g.userData.colors = colors;
  g.userData.idle = (t) => {
    body.rotation.z = Math.sin(t * sway) * 0.035;
    body.rotation.x = 0.06 + Math.sin(t * sway * 0.7) * 0.02;
    if (t >= nextYawn) { yawnStart = t; nextYawn = t + rng.int(8, 14); }
    const y = t - yawnStart;
    const k = y >= 0 && y < 2.2 ? Math.sin((y / 2.2) * Math.PI) : 0;
    head.rotation.x = 0.18 - 0.35 * k;
    mouth.scale.y = 1 + 5 * k;
  };
  return g;
}
