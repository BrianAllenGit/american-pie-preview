// Road lookups over MapData: nearest road point, road under a point, cross streets, map grid, street index.
import { nearestOnSegment, normalizeName, displayName, polylineLength } from './project.js';

const CELL = 50;
const key = (i, j) => `${i},${j}`;

/** Heading for a direction vector: 0 faces north (-z), PI/2 faces east (+x). */
export const headingOf = (dx, dz) => Math.atan2(dx, -dz);

export function createGraph(map) {
  const roads = map.roads || [];
  const byId = new Map(roads.map((r) => [r.id, r]));
  const cells = new Map();
  const segs = [];
  for (const r of roads) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const s = { r, ax, az, bx, bz };
      const idx = segs.push(s) - 1;
      const pad = r.width / 2;
      const i0 = Math.floor((Math.min(ax, bx) - pad) / CELL), i1 = Math.floor((Math.max(ax, bx) + pad) / CELL);
      const j0 = Math.floor((Math.min(az, bz) - pad) / CELL), j1 = Math.floor((Math.max(az, bz) + pad) / CELL);
      for (let i2 = i0; i2 <= i1; i2++) for (let j = j0; j <= j1; j++) {
        const k = key(i2, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(idx);
      }
    }
  }

  // Ring search: cells at Chebyshev ring n are at least (n - 1) * CELL away, so stop once that beats the best.
  function nearestSeg(x, z, maxRing = 90, filter = null) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    let best = null;
    const seen = new Set();
    for (let n = 0; n <= maxRing; n++) {
      if (best && (n - 1) * CELL > best.d) break;
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== n) continue;
        for (const idx of cells.get(key(i, j)) || []) {
          if (seen.has(idx)) continue; seen.add(idx);
          const s = segs[idx];
          if (filter && !filter(s.r)) continue;
          const p = nearestOnSegment(x, z, s.ax, s.az, s.bx, s.bz);
          if (!best || p.d < best.d) best = { ...p, s };
        }
      }
    }
    return best;
  }

  function nearestRoadPoint(x, z) {
    const b = nearestSeg(x, z);
    if (!b) return null;
    const { s } = b;
    return { x: b.x, z: b.z, heading: headingOf(s.bx - s.ax, s.bz - s.az), roadId: s.r.id, dist: b.d };
  }

  function roadAt(x, z) {
    const b = nearestSeg(x, z, 1);
    return b && b.d <= b.s.r.width / 2 ? b.s.r : null;
  }

  const inters = map.intersections || [];
  function intersectionsNear(x, z, r) {
    return inters.filter((it) => Math.hypot(it.x - x, it.z - z) <= r);
  }

  function crossStreet(address) {
    const road = byId.get(address.roadId);
    const own = normalizeName(road && road.name ? road.name : address.street);
    let best = null;
    for (const it of inters) {
      const names = it.names.map((n) => [n, normalizeName(n)]);
      if (!names.some(([, k]) => k === own)) continue;
      const other = names.find(([, k]) => k !== own);
      if (!other) continue;
      const d = Math.hypot(it.x - address.x, it.z - address.z);
      if (!best || d < best.d) best = { d, name: displayName(other[0]) };
    }
    return best ? best.name : null;
  }

  return { nearestRoadPoint, roadAt, crossStreet, intersectionsNear, roadById: (id) => byId.get(id) || null };
}

const COLS = 'ABCDEFGH';
/** Map grid: columns A to H and rows 1 to 8, 500 m squares from (-2000, -2000). */
export function gridRef(x, z) {
  const c = Math.min(7, Math.max(0, Math.floor((x + 2000) / 500)));
  const r = Math.min(7, Math.max(0, Math.floor((z + 2000) / 500)));
  return `${COLS[c]}${r + 1}`;
}

/** Street index for the paper map: one row per named road, grid squares it passes through. */
export function streetIndex(map) {
  const groups = new Map();
  for (const r of map.roads || []) {
    if (!r.name) continue;
    const k = normalizeName(r.name);
    if (!groups.has(k)) groups.set(k, { name: displayName(r.name), refs: new Set(), length: 0 });
    const g = groups.get(k);
    g.length += polylineLength(r.pts);
    for (let i = 0; i < r.pts.length; i++) {
      g.refs.add(gridRef(r.pts[i][0], r.pts[i][1]));
      if (i < r.pts.length - 1) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 100);
        for (let t = 1; t < n; t++) g.refs.add(gridRef(ax + ((bx - ax) * t) / n, az + ((bz - az) * t) / n));
      }
    }
  }
  return [...groups.values()]
    .map((g) => ({ name: g.name, refs: [...g.refs].sort(), length: Math.round(g.length) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
