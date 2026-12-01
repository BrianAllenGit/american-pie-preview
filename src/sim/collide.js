// Car collisions with building footprints, tree trunks and the edge of town. Pure.
// The car is a circle. Movement is swept in substeps shorter than radius / 2, so no wall is ever skipped.
import { pointInPolygon, nearestOnSegment } from '../map/project.js';

const CELL = 50;
const key = (i, j) => `${i},${j}`;

export function createColliders({ buildings = [], trees = [], edgeRadius = 2000 } = {}) {
  const cells = new Map();
  const add = (minX, minZ, maxX, maxZ, item) => {
    for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++)
      for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
        const k = key(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(item);
      }
  };
  const polys = [];
  for (const b of buildings) {
    if (!b || !Array.isArray(b.pts) || b.pts.length < 3) continue;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [x, z] of b.pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    const item = { type: 'poly', pts: b.pts, id: b.id };
    polys.push(item);
    add(minX, minZ, maxX, maxZ, item);
  }
  for (const t of trees) add(t.x - t.r, t.z - t.r, t.x + t.r, t.z + t.r, { type: 'circle', x: t.x, z: t.z, r: t.r });
  return { cells, edgeRadius, count: polys.length + trees.length, buildingCount: polys.length };
}

function nearby(c, x, z, r) {
  const out = new Set();
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++)
      for (const it of c.cells.get(key(i, j)) || []) out.add(it);
  return out;
}

// Push the circle at (x, z) out of one shape. Returns null or {nx, nz, depth}.
function contact(it, x, z, radius) {
  if (it.type === 'circle') {
    const dx = x - it.x, dz = z - it.z, d = Math.hypot(dx, dz), need = radius + it.r;
    if (d >= need) return null;
    return d > 1e-9 ? { nx: dx / d, nz: dz / d, depth: need - d } : { nx: 1, nz: 0, depth: need };
  }
  const pts = it.pts;
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    const n = nearestOnSegment(x, z, ax, az, bx, bz);
    if (!best || n.d < best.d) best = n;
  }
  const inside = pointInPolygon(x, z, pts);
  if (!inside && best.d >= radius) return null;
  let nx = x - best.x, nz = z - best.z;
  const L = Math.hypot(nx, nz);
  if (L > 1e-9) { nx /= L; nz /= L; } else { nx = 1; nz = 0; }
  if (inside) { nx = -nx; nz = -nz; return { nx, nz, depth: radius + best.d }; }
  return { nx, nz, depth: radius - best.d };
}

/** True when a circle of this radius at (x, z) overlaps anything. */
export function overlaps(c, x, z, radius = 1.4) {
  if (Math.hypot(x, z) > c.edgeRadius - radius) return true;
  for (const it of nearby(c, x, z, radius + 2)) if (contact(it, x, z, radius)) return true;
  return false;
}

/**
 * Sweep the car from (prevX, prevZ) to (car.x, car.z).
 * @returns {{x:number, z:number, speedScale:number, hit:boolean, nx:number, nz:number}}
 */
export function resolve(c, car, prevX, prevZ, radius = 1.4) {
  let x = Number.isFinite(prevX) ? prevX : car.x, z = Number.isFinite(prevZ) ? prevZ : car.z;
  let mx = car.x - x, mz = car.z - z;
  const total = Math.hypot(mx, mz);
  const vx = total > 1e-9 ? mx / total : 0, vz = total > 1e-9 ? mz / total : 0;
  const steps = Math.max(1, Math.ceil(total / (radius / 2 - 1e-6)));
  let sx = mx / steps, sz = mz / steps;
  let hit = false, speedScale = 1, hnx = 0, hnz = 0;
  const settle = () => {
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const it of nearby(c, x, z, radius + 2)) {
        const k = contact(it, x, z, radius);
        if (!k) continue;
        x += k.nx * (k.depth + 1e-4); z += k.nz * (k.depth + 1e-4);
        moved = true; hit = true; hnx = k.nx; hnz = k.nz;
        const into = -(vx * k.nx + vz * k.nz);
        if (into > 0.02) speedScale = Math.min(speedScale, 0.7 * Math.sqrt(Math.max(0, 1 - into * into)));
        const sn = sx * k.nx + sz * k.nz; // remove the remaining motion into the surface: slide along it
        if (sn < 0) { sx -= sn * k.nx; sz -= sn * k.nz; }
      }
      const R = c.edgeRadius - radius, d = Math.hypot(x, z);
      if (d > R) {
        const nx = -x / d, nz = -z / d;
        x = -nx * R; z = -nz * R;
        moved = true; hit = true; hnx = nx; hnz = nz;
        const into = -(vx * nx + vz * nz);
        if (into > 0.02) speedScale = Math.min(speedScale, 0.7 * Math.sqrt(Math.max(0, 1 - into * into)));
        const sn = sx * nx + sz * nz; if (sn < 0) { sx -= sn * nx; sz -= sn * nz; }
      }
      if (!moved) break;
    }
  };
  settle(); // a car that starts wedged is pushed out first
  for (let i = 0; i < steps; i++) { x += sx; z += sz; settle(); }
  return { x, z, speedScale, hit, nx: hnx, nz: hnz };
}

/**
 * After a glancing hit, turn the nose a little toward the wall's direction so the car slides off instead of grinding.
 * Head-on hits (more than 40 degrees into the wall) keep their heading.
 */
export function deflectHeading(heading, speed, nx, nz) {
  if (!nx && !nz) return heading;
  const fx = Math.sin(heading) * Math.sign(speed || 1), fz = -Math.cos(heading) * Math.sign(speed || 1);
  const into = -(fx * nx + fz * nz);
  if (into <= 0 || into > Math.sin((40 * Math.PI) / 180)) return heading;
  let tx = fx + into * nx, tz = fz + into * nz; // forward with the into-wall part removed
  const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
  if ((speed || 1) < 0) { tx = -tx; tz = -tz; }
  const target = Math.atan2(tx, -tz);
  let d = target - heading;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return heading + d * 0.5;
}

/**
 * "Back on the road": the nearest road point that is free of buildings and trees, facing along the road.
 * Walks along the nearest road, then tries further roads, so a road that runs under a building never traps the car.
 */
export function findResetPoint(graph, c, x, z, radius = 1.4, heading = null) {
  const tryAt = (px, pz) => !overlaps(c, px, pz, radius + 0.3);
  // Of the two ways along the road, keep the one closer to where the car was pointing.
  const face = (h) => (heading === null || Math.cos(h - heading) >= 0 ? h : h + Math.PI);
  const done = (n) => ({ x: n.x, z: n.z, heading: face(n.heading) });
  const first = graph.nearestRoadPoint(x, z);
  if (!first) return null;
  if (tryAt(first.x, first.z)) return done(first);
  const fx = Math.sin(first.heading), fz = -Math.cos(first.heading);
  for (let d = 4; d <= 200; d += 4) {
    for (const s of [1, -1]) {
      const n = graph.nearestRoadPoint(first.x + fx * d * s, first.z + fz * d * s);
      if (n && n.dist < 6 && tryAt(n.x, n.z)) return done(n);
    }
  }
  for (let r = 10; r <= 400; r += 10) {
    for (let a = 0; a < 16; a++) {
      const n = graph.nearestRoadPoint(x + Math.cos((a * Math.PI) / 8) * r, z + Math.sin((a * Math.PI) / 8) * r);
      if (n && tryAt(n.x, n.z)) return done(n);
    }
  }
  return done(first);
}
