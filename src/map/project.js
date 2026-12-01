// Flat-earth projection around 150 Main Street, plus small 2D geometry helpers.
// World: metres, x east, z south (north is minus z), heading 0 faces north.

export const ORIGIN = { lat: 41.3045, lon: -73.2540 };
const COS0 = Math.cos((ORIGIN.lat * Math.PI) / 180);

/** @returns {{x:number, z:number}} */
export function project(lat, lon) {
  return { x: (lon - ORIGIN.lon) * 111320 * COS0, z: -(lat - ORIGIN.lat) * 110540 };
}

/** Matching key for street names: trim, strip straight and curly quotes, collapse spaces, lower case. */
export function normalizeName(s) {
  return String(s ?? '').replace(/["'‘’“”`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Display form: quotes stripped, spaces collapsed, case kept. */
export function displayName(s) {
  return String(s ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
}

export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

/** Nearest point on segment a-b to p, with t in [0, 1]. */
export function nearestOnSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const L = dx * dx + dz * dz;
  let t = L > 0 ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = ax + t * dx, z = az + t * dz;
  return { x, z, t, d: Math.hypot(px - x, pz - z) };
}

/** Nearest point on a polyline [[x, z], ...]: point, distance, segment index, unit direction. */
export function nearestOnPolyline(px, pz, pts) {
  let best = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const n = nearestOnSegment(px, pz, ax, az, bx, bz);
    if (!best || n.d < best.d) {
      const L = Math.hypot(bx - ax, bz - az) || 1;
      best = { x: n.x, z: n.z, d: n.d, seg: i, dx: (bx - ax) / L, dz: (bz - az) / L };
    }
  }
  return best;
}

/** Signed area (shoelace) of an open ring [[x, z], ...]. */
export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
    a += x1 * z2 - x2 * z1;
  }
  return a / 2;
}

/** Area centroid of an open ring; falls back to the vertex mean for a degenerate ring. */
export function centroid(pts) {
  const A = signedArea(pts);
  if (Math.abs(A) < 1e-9) {
    let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; }
    return { x: x / pts.length, z: z / pts.length };
  }
  let cx = 0, cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
    const c = x1 * z2 - x2 * z1;
    cx += (x1 + x2) * c; cz += (z1 + z2) * c;
  }
  return { x: cx / (6 * A), z: cz / (6 * A) };
}

export function pointInPolygon(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export const polylineLength = (pts) => {
  let L = 0; for (let i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return L;
};
