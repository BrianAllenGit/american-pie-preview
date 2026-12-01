// The shop interior as pure data: room, counter, door, where Kyle stands, and the colliders a walker bumps into.
// Local coordinates: x east, z south, heading 0 faces north (-z), the same as the town. The room is drawn far from the
// town (see ORIGIN), so nothing in the town can ever overlap it.
import { createColliders } from './collide.js';

export const ORIGIN = Object.freeze({ x: 0, z: 3000 }); // where local (0, 0) sits in world coordinates
export const SHOP = Object.freeze({
  x0: -5, x1: 5, z0: -4.5, z1: 4.5, height: 3.1,
  door: Object.freeze({ x: 0, z: 4.5, halfW: 0.65 }), // the doorway in the south wall
  doorwayZ: 4.15, // walking past this line, inside the doorway, leaves the shop
  rearmZ: 3.75, // the door counts as armed once you are north of this, so backing straight out from the spawn works
  spawn: Object.freeze({ x: 0, z: 3.3, heading: 0 }), // just inside the door, facing the counter
  counter: Object.freeze({ x0: -5, x1: 5, z0: -2.5, z1: -1.7, height: 1.05 }),
  kyle: Object.freeze({ x: 0, z: -3.2, yaw: 0 }), // behind the counter, facing the customer (+z)
  register: Object.freeze({ x: 1.7, z: -2.1 }),
  table: Object.freeze({ x0: 2.9, x1: 4.3, z0: 1.0, z1: 2.0 }),
  bench: Object.freeze({ x0: 4.3, x1: 5, z0: -0.9, z1: 0.5 }),
});

const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const T = 0.25; // wall thickness

/** The solid shapes, as polygons. Walls, the counter, the table and the bench. */
export function shopSolids() {
  const s = SHOP, d = s.door;
  return [
    { id: 'wall-n', pts: rect(s.x0 - T, s.z0 - T, s.x1 + T, s.z0) },
    { id: 'wall-w', pts: rect(s.x0 - T, s.z0 - T, s.x0, s.z1 + T) },
    { id: 'wall-e', pts: rect(s.x1, s.z0 - T, s.x1 + T, s.z1 + T) },
    { id: 'wall-sw', pts: rect(s.x0 - T, s.z1, d.x - d.halfW, s.z1 + T) },
    { id: 'wall-se', pts: rect(d.x + d.halfW, s.z1, s.x1 + T, s.z1 + T) },
    { id: 'counter', pts: rect(s.counter.x0, s.counter.z0, s.counter.x1, s.counter.z1) },
    { id: 'table', pts: rect(s.table.x0, s.table.z0, s.table.x1, s.table.z1) },
    { id: 'bench', pts: rect(s.bench.x0, s.bench.z0, s.bench.x1, s.bench.z1) },
  ];
}

export function createShopColliders() {
  return createColliders({ buildings: shopSolids(), edgeRadius: 1e9 });
}

/** Distance from (x, z) to the counter's front edge (0 or less is touching it). */
export function counterDistance(x, z) {
  const c = SHOP.counter;
  const dx = Math.max(c.x0 - x, 0, x - c.x1), dz = Math.max(c.z0 - z, 0, z - c.z1);
  return Math.hypot(dx, dz);
}

/** True when a walker standing at (x, z) is on the customer side of the counter and in reach of it. */
export function atCounter(x, z, reach = 1.15) {
  return z > SHOP.counter.z1 && counterDistance(x, z) <= reach;
}

/** True when (x, z) is in the doorway, far enough out that the player means to leave. */
export function inDoorway(x, z) {
  const d = SHOP.door;
  return z >= SHOP.doorwayZ && Math.abs(x - d.x) <= d.halfW;
}

/** True when (x, z) is inside the room (a sanity check for tests and the loop). */
export const insideRoom = (x, z) => x > SHOP.x0 && x < SHOP.x1 && z > SHOP.z0 && z < SHOP.z1 + 1;
