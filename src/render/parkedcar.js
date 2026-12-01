// The car seen from outside, parked where you left it: a faded brown 1984 sedan built from boxes. Local forward is -z, as in the rig.
import * as THREE from '../three.js';
import { retroMaterial } from './retro.js';

export function createParkedCar() {
  const g = new THREE.Group();
  g.name = 'parked-car';
  const part = (geo, m, x, y, z, name) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.name = name; g.add(o); return o; };
  const paint = retroMaterial({ color: 0x7a5a3a }), glass = retroMaterial({ color: 0x2a3238 }), tire = retroMaterial({ color: 0x161616 }), chrome = retroMaterial({ color: 0xb8b8b8 });
  part(new THREE.BoxGeometry(1.85, 0.62, 4.7), paint, 0, 0.62, 0, 'body');
  part(new THREE.BoxGeometry(1.64, 0.5, 2.3), glass, 0, 1.16, 0.3, 'cabin-glass');
  part(new THREE.BoxGeometry(1.6, 0.06, 2.1), paint, 0, 1.44, 0.3, 'roof');
  part(new THREE.BoxGeometry(1.86, 0.1, 4.72), chrome, 0, 0.36, 0, 'bumper-strip');
  for (const sx of [-1, 1]) for (const sz of [-1.5, 1.5]) {
    const w = part(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10).rotateZ(Math.PI / 2), tire, sx * 0.95, 0.33, sz, 'wheel');
    w.userData.side = sx;
  }
  const head = new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), tail = new THREE.MeshBasicMaterial({ color: 0xa01810 });
  for (const sx of [-1, 1]) { part(new THREE.BoxGeometry(0.4, 0.16, 0.04), head, sx * 0.6, 0.72, -2.36, 'headlight'); part(new THREE.BoxGeometry(0.4, 0.14, 0.04), tail, sx * 0.6, 0.74, 2.36, 'taillight'); }
  g.visible = false;
  return {
    group: g,
    /** Put the car where it is parked. */
    place(car) { g.position.set(car.x, 0, car.z); g.rotation.y = -car.heading; },
    show(on) { g.visible = !!on; },
  };
}
