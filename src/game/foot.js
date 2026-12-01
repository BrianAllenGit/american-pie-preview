// Walking, as pure rules: where you are (car, outside, shop), how you move, what Interact does, what the prompt says.
// Nothing here touches the DOM or three.js. The loop in main.js turns the answers into captions, menus and camera moves.
import { resolve, overlaps } from '../sim/collide.js';
import { atCounter } from '../sim/shop.js';

export const FOOT = Object.freeze({
  speed: 2.6, // m/s, a brisk walk
  backward: 0.6, // walking backward is slower
  strafe: 0.75,
  turnRate: 2.1, // rad/s at full turn
  radius: 0.35,
  eye: 1.62, // eye height in metres
  doorR: 1.3, // within this of the shop door from outside, you walk in
  carReach: 3.2, // within this of the parked car, Interact gets you in
  exitDist: 2.0, // where you land beside the car
  porchR: 2.2, // within this of a porch stand spot, Interact knocks
  shopZone: 30, // within this of the shop door, the car can let you out
  houseZone: 25, // within this of a mailbox you have an order for, the car can let you out
  stopSpeed: 1, // the car must be slower than this to get out
  bob: 0.03, // metres of head bob at a full walk
  stepLen: 1.5, // metres per footstep
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export const PLACES = Object.freeze(['car', 'outside', 'shop']);

/** Where you are after an event. A move the rules do not allow leaves you where you are. */
export function placeAfter(place, event) {
  const t = { car: { exitCar: 'outside' }, outside: { enterCar: 'car', enterShop: 'shop' }, shop: { leaveShop: 'outside' } };
  return (t[place] && t[place][event]) || place;
}

/** A fresh on-foot state. `armed` stops a door from sending you straight back through it. */
export function newFoot({ x = 0, z = 0, heading = 0, place = 'outside', armed = false } = {}) {
  return { place, x: num(x), z: num(z), heading: num(heading), armed, phase: 0, moving: 0 };
}

/** Walk input from an inputFrom result: forward -1..1, turn -1..1, strafe -1..1. */
export function walkInput(input) {
  const i = input || {};
  return {
    fwd: clamp(num(i.throttle) - num(i.brake) + num(i.walkY), -1, 1),
    turn: clamp(num(i.steer) + num(i.rightX), -1, 1),
    strafe: clamp(num(i.strafe), -1, 1),
  };
}

/** Push (x, z) out of round obstacles such as the parked car. */
export function pushOut(x, z, circles, radius) {
  for (const c of circles || []) {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), need = radius + c.r;
    if (d >= need) continue;
    if (d > 1e-9) { x = c.x + (dx / d) * need; z = c.z + (dz / d) * need; } else x = c.x + need;
  }
  return { x, z };
}

/**
 * One step on foot. dt is clamped to 0.1 s so a long frame never carries you through a wall.
 * @returns the new state, plus `hit` when something blocked the move
 */
export function stepFoot(s, w, dt, { colliders, circles = [], radius = FOOT.radius } = {}) {
  dt = clamp(num(dt), 0, 0.1);
  const n = { ...s };
  if (dt === 0) return { ...n, hit: false };
  n.heading = s.heading + clamp(num(w.turn), -1, 1) * FOOT.turnRate * dt;
  const f = clamp(num(w.fwd), -1, 1), st = clamp(num(w.strafe), -1, 1);
  const fSpeed = f * FOOT.speed * (f < 0 ? FOOT.backward : 1), sSpeed = st * FOOT.speed * FOOT.strafe;
  const sinH = Math.sin(n.heading), cosH = Math.cos(n.heading);
  let vx = sinH * fSpeed + cosH * sSpeed, vz = -cosH * fSpeed + sinH * sSpeed;
  const sp = Math.hypot(vx, vz);
  if (sp > FOOT.speed) { vx *= FOOT.speed / sp; vz *= FOOT.speed / sp; } // no faster along a diagonal
  const target = { x: s.x + vx * dt, z: s.z + vz * dt };
  let hit = false;
  if (colliders) {
    const r = resolve(colliders, target, s.x, s.z, radius);
    hit = r.hit; target.x = r.x; target.z = r.z;
  }
  const p = pushOut(target.x, target.z, circles, radius);
  if (p.x !== target.x || p.z !== target.z) hit = true;
  n.x = p.x; n.z = p.z;
  const moved = Math.hypot(n.x - s.x, n.z - s.z);
  n.moving = moved / dt / FOOT.speed; // 0..1, how much of a full walk this frame was
  n.phase = (s.phase + (moved / FOOT.stepLen) * Math.PI) % (Math.PI * 2);
  return { ...n, hit };
}

/** Head bob in metres: a gentle up and down while walking, never any with reduced motion. */
export function walkBob(s, reduced) {
  if (reduced) return 0;
  return Math.abs(Math.sin(s.phase)) * FOOT.bob * clamp(num(s.moving), 0, 1);
}

/** True once per footstep: the phase crossed a multiple of pi. */
export const stepped = (prevPhase, phase) => Math.floor(prevPhase / Math.PI) !== Math.floor(phase / Math.PI) && phase !== prevPhase;

/**
 * A spot to get out of the car: beside the driver's door, then the other side, then behind, then ahead.
 * @param {{x,z,heading}} car @param {(x:number,z:number)=>boolean} free
 */
export function exitSpot(car, free) {
  const fx = Math.sin(car.heading), fz = -Math.cos(car.heading), rx = Math.cos(car.heading), rz = Math.sin(car.heading);
  const d = FOOT.exitDist;
  const tries = [[-rx * d, -rz * d], [rx * d, rz * d], [-fx * 3.4, -fz * 3.4], [fx * 3.4, fz * 3.4], [-rx * 3.2, -rz * 3.2], [rx * 3.2, rz * 3.2]];
  for (const [dx, dz] of tries) if (free(car.x + dx, car.z + dz)) return { x: car.x + dx, z: car.z + dz, heading: car.heading };
  return null;
}

/** Four round obstacles in a row that make up a parked car (1.9 m wide, 4.7 m long), so you cannot walk through it. */
export const carCircles = (car) => [-1.6, -0.55, 0.55, 1.6].map((k) => ({ x: car.x + Math.sin(car.heading) * k, z: car.z - Math.cos(car.heading) * k, r: 0.95 }));

/**
 * True when the walker is in front of the shop door, lined up with it and heading at it: in front of the wall (not beside or
 * behind it), less than 0.7 m off the door's centre line, and facing within 60 degrees of straight at it.
 * @param {{x:number,z:number,heading:number}} me @param {{x:number,z:number,nx:number,nz:number}} door nx, nz is the outward normal
 */
export function doorFacing(me, door) {
  const rx = me.x - door.x, rz = me.z - door.z;
  const front = rx * door.nx + rz * door.nz, lateral = rx * -door.nz + rz * door.nx;
  const toward = Math.sin(me.heading) * -door.nx + -Math.cos(me.heading) * -door.nz; // forward . (into the door)
  return front > 0 && Math.abs(lateral) < 0.7 && toward > 0.5;
}

/**
 * The door rule. From outside, walking into the shop door takes you in; inside, walking out the doorway takes you out.
 * `armed` goes false after a trip through a door and comes back once you have stepped away from it.
 * @param {{place:string, armed:boolean}} s
 * @param {{doorDist:number, facing:boolean, inDoorway:boolean, awayFromDoor:boolean}} g distance to the outside door, lined up and heading at it (doorFacing), in the doorway, clear of the door
 * @returns {{event:'enterShop'|'leaveShop'|null, armed:boolean}}
 */
export function doorCheck(s, g) {
  if (s.place !== 'outside' && s.place !== 'shop') return { event: null, armed: s.armed };
  if (!s.armed) return { event: null, armed: !!g.awayFromDoor };
  if (s.place === 'outside' && g.doorDist < FOOT.doorR && g.facing) return { event: 'enterShop', armed: false };
  if (s.place === 'shop' && g.inDoorway) return { event: 'leaveShop', armed: false };
  return { event: null, armed: true };
}

/**
 * What Interact does right now. `ctx`:
 *  place, carSpeed, outOfGas, atShopZone, atGas, carried (count), houseZone (a mailbox you hold an order for is near the car),
 *  nearCar (on foot, within reach), atPorch (on foot, at a porch stand spot), atCounter (in the shop, in reach)
 * @returns {'rescue'|'getOut'|'gas'|'getIn'|'knock'|'counter'|null}
 */
export function interactFor(ctx) {
  switch (ctx.place) {
    case 'car': {
      const still = Math.abs(num(ctx.carSpeed)) <= FOOT.stopSpeed;
      if (ctx.outOfGas && Math.abs(num(ctx.carSpeed)) < 0.3 && !ctx.atShopZone) return 'rescue';
      if (!still) return null;
      if (ctx.atShopZone) return 'getOut';
      if (ctx.atGas) return 'gas';
      if (ctx.carried > 0 && ctx.houseZone) return 'getOut';
      return null;
    }
    case 'outside':
      if (ctx.carried > 0 && ctx.atPorch) return 'knock';
      if (ctx.nearCar) return 'getIn';
      return null;
    case 'shop':
      return ctx.atCounter ? 'counter' : null;
    default: return null;
  }
}

/** The prompt text for what Interact would do. `key` is the name of the Interact key, such as F. */
export function promptFor(action, key) {
  switch (action) {
    case 'rescue': return `Out of gas. ${key}: Call the shop`;
    case 'getOut': return `${key}: Get out`;
    case 'gas': return `${key}: Pump gas`;
    case 'getIn': return `${key}: Get in the car`;
    case 'knock': return `${key}: Knock on the door`;
    case 'counter': return `${key}: Talk to Kyle at the counter`;
    default: return '';
  }
}

/** What the pickup menu is shown. The same three fields the car window used, so the menu and its outcome do not change. */
export const pickupModel = (shift, max) => ({ waiting: shift.waiting, carried: shift.carried, max, onFoot: true });

/**
 * Where to stand to knock: the point you can actually walk to from `from` that is nearest the porch. Flood-fills a 0.5 m grid
 * around `from` (at most `span` metres out) so a house behind a fence or a hedge still has a spot you can reach, and stops early
 * once it is within 1 m of the porch. Pure, and cached by the caller.
 */
export function reachableStand(colliders, from, porch, { radius = 0.4, cell = 0.5, span = 60 } = {}) {
  const blocked = (x, z) => overlaps(colliders, x, z, radius);
  // start from the nearest clear point to `from` (a mailbox can sit just inside a collider)
  let start = { x: from.x, z: from.z };
  if (blocked(start.x, start.z)) {
    let found = false;
    for (let r = cell; r <= 4 && !found; r += cell) for (let a = 0; a < 16 && !found; a++) {
      const x = from.x + Math.cos((a * Math.PI) / 8) * r, z = from.z + Math.sin((a * Math.PI) / 8) * r;
      if (!blocked(x, z)) { start = { x, z }; found = true; }
    }
    if (!found) return { x: porch.x, z: porch.z, reached: false };
  }
  const n = Math.ceil(span / cell), W = 2 * n + 1;
  const seen = new Uint8Array(W * W);
  const at = (i, j) => ({ x: start.x + (i - n) * cell, z: start.z + (j - n) * cell });
  const queue = [[n, n]]; seen[n * W + n] = 1;
  let best = { d: Math.hypot(start.x - porch.x, start.z - porch.z), x: start.x, z: start.z };
  for (let h = 0; h < queue.length; h++) {
    const [i, j] = queue[h], p = at(i, j), d = Math.hypot(p.x - porch.x, p.z - porch.z);
    if (d < best.d) best = { d, x: p.x, z: p.z };
    if (d < 1) break;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= W || seen[nj * W + ni]) continue;
      seen[nj * W + ni] = 1;
      const q = at(ni, nj);
      if (Math.hypot(q.x - start.x, q.z - start.z) > span || blocked(q.x, q.z)) continue;
      queue.push([ni, nj]);
    }
  }
  return { x: best.x, z: best.z, reached: best.d < 2 };
}

export { atCounter };
