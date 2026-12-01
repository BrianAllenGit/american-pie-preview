// Procedural house detail, all merged into plain arrays by world.js: roof shapes, doors, porches, chimneys, driveways, fences,
// and filler houses where a street frontage has no real building. Pure geometry helpers, no three.js, so it is tested in Node.
import { signedArea } from '../map/project.js';

/** 90s Connecticut walls: colonial yellow, white, sage, cape cod grey, slate blue, tan, cream, barn red, brick. */
export const HOUSE_WALLS = ['#e6d58f', '#f0ede4', '#a9b79a', '#b5b9b5', '#7d94a6', '#cdb99a', '#efe5c6', '#9a4234', '#a2523f', '#c9d0c4', '#d8c08a', '#8aa08c'];
export const HOUSE_ROOFS = ['#2f2d2c', '#3b3836', '#4b3b2f', '#55483c', '#2e3834', '#4a4f52', '#5a3a30'];
export const DOORS = ['#7a1f1a', '#1f3a5f', '#1f4a2c', '#2a2a2a', '#c8b070', '#6a2a50'];
export const ROOF_TYPES = ['gable', 'hip', 'flat'];

export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** gable 60 percent, hip 28, flat 12, by hash of the id */
export const roofTypeFor = (id) => { const k = (hashStr(String(id)) >>> 4) % 100; return k < 60 ? 'gable' : k < 88 ? 'hip' : 'flat'; };

/** A small four-corner footprint is a house. Returns its oriented corners (a to b is a long side) or null. */
export function houseShape(pts) {
  if (!pts || pts.length !== 4) return null;
  let p = pts;
  if (signedArea(p) > 0) p = [...p].reverse();
  const area = Math.abs(signedArea(p));
  if (area >= 320 || area < 25) return null;
  const d01 = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]), d12 = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]);
  const [a, b, c, d] = d01 >= d12 ? [p[0], p[1], p[2], p[3]] : [p[1], p[2], p[3], p[0]];
  const len = Math.max(d01, d12), wid = Math.min(d01, d12);
  return { a, b, c, d, len, wid, cx: (a[0] + c[0]) / 2, cz: (a[1] + c[1]) / 2, area };
}

const col = (hex) => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];

function pushTri(out, a, b, c, hint, color) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const p = nx * hint[0] + ny * hint[1] + nz * hint[2] < 0 ? [a, c, b] : [a, b, c];
  for (const q of p) { out.pos.push(q[0], q[1], q[2]); out.col.push(color[0], color[1], color[2]); }
}
/** Box centred at (cx, cy, cz), half sizes along the unit direction (ux, uz), up, and its perpendicular. */
export function box(out, cx, cy, cz, ux, uz, hl, hh, hw, hex) {
  const color = col(hex), vx = -uz, vz = ux;
  const P = (sl, sy, sw) => [cx + ux * hl * sl + vx * hw * sw, cy + hh * sy, cz + uz * hl * sl + vz * hw * sw];
  const f = (a, b, c, d, n) => { pushTri(out, a, b, c, n, color); pushTri(out, a, c, d, n, color); };
  f(P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), [-vx, 0, -vz]);
  f(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [vx, 0, vz]);
  f(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), [-ux, 0, -uz]);
  f(P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), [ux, 0, uz]);
  f(P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), [0, 1, 0]);
}
/** Four corners of a rectangle centred at (cx, cz), half length hl along (ux, uz), half width hw across. */
export function rectPoly(cx, cz, ux, uz, hl, hw) {
  const vx = -uz, vz = ux;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + ux * hl * a + vx * hw * b, cz + uz * hl * a + vz * hw * b]);
}
/** A flat quad lying on the ground at height y along a segment, width w. */
export function groundStrip(out, x0, z0, x1, z1, w, y, hex) {
  const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, color = col(hex);
  const A = [x0 + nx, y, z0 + nz], B = [x0 - nx, y, z0 - nz], C = [x1 - nx, y, z1 - nz], D = [x1 + nx, y, z1 + nz];
  pushTri(out, A, B, C, [0, 1, 0], color); pushTri(out, A, C, D, [0, 1, 0], color);
}

/** Roof triangles for a hip roof over the oriented rectangle; ridge shorter than the house. */
export function hipRoof(out, s, h, rh, color) {
  const { a, b, c, d, len, wid, cx, cz } = s;
  const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, hr = Math.max(0.2, len / 2 - wid / 2);
  const r0 = [cx - ux * hr, rh, cz - uz * hr], r1 = [cx + ux * hr, rh, cz + uz * hr];
  const P = (p) => [p[0], h, p[1]];
  const out1 = (m) => [m[0] - cx, 1.5, m[1] - cz];
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  pushTri(out, P(a), P(b), r1, out1(mid(a, b)), color); pushTri(out, P(a), r1, r0, out1(mid(a, b)), color);
  pushTri(out, P(c), P(d), r0, out1(mid(c, d)), color); pushTri(out, P(c), r0, r1, out1(mid(c, d)), color);
  pushTri(out, P(b), P(c), r1, out1(mid(b, c)), color); pushTri(out, P(d), P(a), r0, out1(mid(d, a)), color);
}

/**
 * Door, step, porch, chimney, driveway and fence for one house. `toRoad` is the nearest road point and `roadHalf` its half width.
 * Details go into `det` (vertex colours), ground strips into `ground`. Returns what it added, for tests.
 */
export function houseDetails(det, ground, s, { id, h, rh, roofType, toRoad, roadHalf }) {
  const k = hashStr(String(id));
  const { a, b, c, d, len, wid, cx, cz } = s;
  const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
  const mAB = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], mCD = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
  const dAB = Math.hypot(mAB[0] - toRoad.x, mAB[1] - toRoad.z), dCD = Math.hypot(mCD[0] - toRoad.x, mCD[1] - toRoad.z);
  const front = dAB <= dCD ? mAB : mCD;
  let nx = front[0] - cx, nz = front[1] - cz; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl; // outward from the front wall
  const off = ((k >>> 3) % 5 - 2) * Math.min(1.4, len * 0.12); // door a little off centre, like real houses
  const dx = front[0] + ux * off, dz = front[1] + uz * off;
  const out = { door: 0, porch: false, chimney: false, driveway: false, fence: false, solids: [], zones: [] };
  // door, flat on the wall
  box(det, dx + nx * 0.06, 1.05, dz + nz * 0.06, ux, uz, 0.5, 1.05, 0.06, DOORS[(k >>> 7) % DOORS.length]); out.door = 1;
  // step slab
  box(det, dx + nx * 0.7, 0.1, dz + nz * 0.7, ux, uz, 1.0, 0.1, 0.7, '#9a968c');
  if ((k >>> 11) % 100 < 50) { // a small porch: two posts and a roof slab
    for (const s2 of [-1, 1]) {
      const px = dx + nx * 1.25 + ux * s2 * 0.95, pz = dz + nz * 1.25 + uz * s2 * 0.95;
      box(det, px, 1.2, pz, ux, uz, 0.06, 1.2, 0.06, '#efece4');
      out.solids.push({ id: `post-${id}-${s2}`, pts: rectPoly(px, pz, ux, uz, 0.12, 0.12), height: 2.4 });
    }
    box(det, dx + nx * 0.95, 2.5, dz + nz * 0.95, ux, uz, 1.25, 0.08, 0.95, '#d8d4c8');
    out.porch = true;
  }
  if (roofType !== 'flat' && (k >>> 14) % 100 < 45) { // brick chimney near one end of the ridge
    const sgn = (k >>> 20) & 1 ? 1 : -1, cxm = cx + ux * sgn * Math.max(0, len * 0.3), czm = cz + uz * sgn * Math.max(0, len * 0.3);
    box(det, cxm, (h + rh) / 2 + 0.9, czm, ux, uz, 0.45, (rh - h) / 2 + 1.1, 0.45, '#8a4a3a');
    out.chimney = true;
  }
  // driveway and fence run from the front toward the road
  const toRx = toRoad.x - front[0], toRz = toRoad.z - front[1], toR = Math.hypot(toRx, toRz) || 1;
  const run = toR - roadHalf - 0.3;
  if (toRx / toR * nx + toRz / toR * nz > 0.6 && run > 4) {
    if ((k >>> 17) % 100 < 62) {
      const side = (k >>> 22) & 1 ? 1 : -1, ox = front[0] + ux * side * (len * 0.28 + 1.6), oz = front[1] + uz * side * (len * 0.28 + 1.6);
      groundStrip(ground, ox, oz, ox + nx * run, oz + nz * run, 2.8, 0.05, '#6f6d6a');
      out.driveway = true;
      // trees keep 1.5 m clear of the driveway on each side
      const mx = ox + nx * run / 2, mz = oz + nz * run / 2, hl = run / 2 + 1.5;
      out.zones.push({ x: mx, z: mz, r: hl + 3, pts: rectPoly(mx, mz, nx, nz, hl, 1.4 + 1.5) });
    } else if ((k >>> 17) % 100 < 85 && run > 7) {
      const dist = Math.min(run * 0.7, 6.5), fx = front[0] + nx * dist, fz = front[1] + nz * dist;
      const n = Math.max(3, Math.round((len + 4) / 2.4));
      for (let i = 0; i <= n; i++) { const t = (i / n - 0.5) * (len + 4); box(det, fx + ux * t, 0.45, fz + uz * t, ux, uz, 0.05, 0.45, 0.05, '#f0eee6'); }
      box(det, fx, 0.7, fz, ux, uz, (len + 4) / 2, 0.04, 0.03, '#f0eee6');
      box(det, fx, 0.3, fz, ux, uz, (len + 4) / 2, 0.04, 0.03, '#f0eee6');
      out.fence = true;
      out.solids.push({ id: `fence-${id}`, pts: rectPoly(fx, fz, ux, uz, (len + 4) / 2, 0.12), height: 0.9 });
      out.zones.push({ x: fx, z: fz, r: (len + 4) / 2 + 3, pts: rectPoly(fx, fz, ux, uz, (len + 4) / 2 + 1, 1.5) });
    }
  }
  return out;
}

/**
 * Filler houses where a street has no real building: along residential-style roads, both sides, a footprint `setback` metres off
 * the road edge, kept only if `free(cx, cz, r, corners)` says the spot is clear. Deterministic from rng. Roads are visited in a
 * seeded shuffle and each gets at most `perRoad` houses, so the cap is spread over the whole town, not spent on the first streets.
 * @returns {{id:string, roadId:string|number, pts:number[][], height:number, filler:true}[]}
 */
export function fillerHouses(roads, { free, rng, step = 28, setback = 13, cap = 400, perRoad = 2 } = {}) {
  const order = roads.filter((r) => r.kind !== 'service' && r.kind !== 'trunk' && r.width <= 9);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const out = [];
  for (const r of order) {
    if (out.length >= cap) break;
    let made = 0;
    // walk the road from a random start so the same stretch is not always the one chosen
    const total = r.pts.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - r.pts[i][0], p[1] - r.pts[i][1]), 0);
    let at = rng.next() * step, sideFirst = rng.next() < 0.5 ? 1 : -1;
    for (; at < total && made < perRoad && out.length < cap; at += step) {
      let d = at, i = 0;
      while (i < r.pts.length - 2 && d > Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1])) { d -= Math.hypot(r.pts[i + 1][0] - r.pts[i][0], r.pts[i + 1][1] - r.pts[i][1]); i++; }
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 1) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      for (const side of [sideFirst, -sideFirst]) {
        if (made >= perRoad || out.length >= cap) break;
        const w = 8 + rng.next() * 3, l = 10 + rng.next() * 4, off = r.width / 2 + setback + w / 2 + rng.next() * 3;
        const cx = ax + tx * d - tz * side * off, cz = az + tz * d + tx * side * off;
        const px = -tz * side, pz = tx * side;
        const P = (a2, b2) => [cx + tx * a2 * l / 2 + px * b2 * w / 2, cz + tz * a2 * l / 2 + pz * b2 * w / 2];
        const pts = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)];
        if (!free(cx, cz, Math.hypot(w, l) / 2 + 2, pts)) continue;
        out.push({ id: `filler-${r.id}-${Math.round(at)}-${side}`, roadId: r.id, pts, height: 5 + Math.floor(rng.next() * 3), filler: true });
        made++;
      }
    }
  }
  return out;
}
