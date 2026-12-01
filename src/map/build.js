// Turn an Overpass JSON extract into the game's MapData. Pure: no I/O, no DOM.
// Street names and house numbers are untrusted data: they are only ever copied as strings.
import { ORIGIN, project, normalizeName, nearestOnPolyline, centroid, signedArea, dist } from './project.js';

/**
 * @typedef {{id:string, name:string|null, kind:'trunk'|'tertiary'|'unclassified'|'residential'|'service', width:number, bridge:boolean, pts:[number,number][], nodeIds:number[]}} Road
 * @typedef {{id:string, pts:[number,number][], height:number}} Building
 * @typedef {{id:string, kind:'area'|'line', pts:[number,number][]}} Water
 * @typedef {{x:number, z:number, names:string[], nodeId:number}} Intersection
 * @typedef {{id:string, number:string, street:string, x:number, z:number, roadId:string, roadX:number, roadZ:number, side:-1|1}} Address
 * @typedef {{version:1, origin:{lat:number, lon:number}, osmBase:string, roads:Road[], buildings:Building[], water:Water[], addresses:Address[], intersections:Intersection[], restaurant:{x:number, z:number, entrance:{x:number, z:number}}, gas:{x:number, z:number}, dropped:{noRoad:number, nameMismatch:number, outOfRange:number, duplicate:number, badNumber:number}}} MapData
 */

export const KIND = { trunk: 'trunk', primary: 'trunk', secondary: 'tertiary', tertiary: 'tertiary', unclassified: 'unclassified', residential: 'residential', service: 'service' };
export const WIDTH = { trunk: 9, tertiary: 7, unclassified: 6, residential: 6, service: 4 };
export const RESTAURANT_WAY = 925398340;
export const GAS_LATLON = { lat: 41.3040364, lon: -73.254618 };
// Not there in 1994 (spec: anachronisms carry no signs); not rechecked for 2004. Its service-tagged parts are not driven either.
export const ANACHRONISMS = new Set(['stepney rail trail']);
const NUMBER_OK = /^[0-9A-Za-z-]{1,6}$/;
const r1 = (v) => Math.round(v * 10) / 10;
const openRing = (pts) => (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.slice(0, -1) : pts);

// Split a polyline into the runs that lie inside the circle of radius R, adding the crossing points.
function clipToCircle(pts, ids, R) {
  const runs = [];
  let cur = null;
  const inside = (p) => p[0] * p[0] + p[1] * p[1] <= R * R;
  const cross = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const A = dx * dx + dz * dz, B = 2 * (a[0] * dx + a[1] * dz), C = a[0] * a[0] + a[1] * a[1] - R * R;
    const D = B * B - 4 * A * C;
    if (!(A > 0) || D < 0) return [];
    const disc = Math.sqrt(D);
    const ts = [(-B - disc) / (2 * A), (-B + disc) / (2 * A)].filter((t) => t >= 0 && t <= 1);
    return ts.map((t) => [a[0] + t * dx, a[1] + t * dz]);
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], inP = inside(p);
    if (i > 0) {
      const q = pts[i - 1], inQ = inside(q);
      if (inQ && !inP) { const c = cross(q, p); if (c.length) { cur.pts.push(c[c.length - 1]); cur.ids.push(-1); } runs.push(cur); cur = null; }
      else if (!inQ && inP) { const c = cross(q, p); cur = { pts: c.length ? [c[0]] : [], ids: c.length ? [-1] : [] }; }
      else if (!inQ && !inP) { const c = cross(q, p); if (c.length === 2) runs.push({ pts: c, ids: [-1, -1] }); }
    } else if (inP) cur = { pts: [], ids: [] };
    if (inP) { cur.pts.push(p); cur.ids.push(ids[i]); }
  }
  if (cur) runs.push(cur);
  return runs.filter((r) => r.pts.length >= 2);
}

/** @returns {MapData} */
export function buildMap(osm, { buildRadius = 2000, deliverRadius = 1609, snapMax = 40 } = {}) {
  const elements = Array.isArray(osm && osm.elements) ? osm.elements : [];
  const nodes = new Map();
  for (const e of elements) {
    if (e.type === 'node' && Number.isFinite(e.lat) && Number.isFinite(e.lon)) nodes.set(e.id, project(e.lat, e.lon));
  }
  const wayPts = (w) => {
    const pts = [], ids = [];
    for (const id of Array.isArray(w.nodes) ? w.nodes : []) { const p = nodes.get(id); if (p) { pts.push([p.x, p.z]); ids.push(id); } }
    return { pts, ids };
  };
  const tagsOf = (e) => (e.tags && typeof e.tags === 'object' ? e.tags : {});

  // Roads
  const roads = [];
  for (const e of elements) {
    if (e.type !== 'way') continue;
    const t = tagsOf(e);
    const kind = KIND[t.highway];
    if (!kind || ANACHRONISMS.has(normalizeName(t.name))) continue;
    const { pts, ids } = wayPts(e);
    if (pts.length < 2) continue;
    const runs = clipToCircle(pts, ids, buildRadius);
    runs.forEach((run, k) => {
      roads.push({
        id: runs.length > 1 ? `${e.id}-${k}` : String(e.id),
        name: typeof t.name === 'string' && t.name.trim() ? t.name.replace(/\s+/g, ' ').trim() : null,
        kind, width: WIDTH[kind], bridge: !!t.bridge && t.bridge !== 'no',
        pts: run.pts, nodeIds: run.ids,
      });
    });
  }

  // Buildings
  const buildings = [];
  let restaurantPts = null;
  for (const e of elements) {
    if (e.type !== 'way') continue;
    const t = tagsOf(e);
    if (!t.building) continue;
    const pts = openRing(wayPts(e).pts);
    if (e.id === RESTAURANT_WAY && pts.length >= 3) restaurantPts = pts;
    if (pts.length < 3) continue;
    const c = centroid(pts);
    if (Math.hypot(c.x, c.z) > buildRadius) continue;
    const area = Math.abs(signedArea(pts));
    const height = t.building === 'retail' || t.building === 'commercial' ? 9 : area > 150 ? 7 : 5;
    buildings.push({ id: String(e.id), pts, height });
  }

  // Water
  const water = [];
  for (const e of elements) {
    if (e.type !== 'way') continue;
    const t = tagsOf(e);
    const isArea = t.natural === 'water';
    if (!isArea && !t.waterway) continue;
    let { pts } = wayPts(e);
    if (pts.length < 2) continue;
    if (!pts.some((p) => Math.hypot(p[0], p[1]) <= buildRadius)) continue;
    if (isArea) { pts = openRing(pts); if (pts.length < 3) continue; }
    water.push({ id: String(e.id), kind: isArea ? 'area' : 'line', pts });
  }

  // Restaurant and gas
  const rc = restaurantPts ? centroid(restaurantPts) : project(41.304604, -73.2540909);
  const mains = roads.filter((r) => normalizeName(r.name) === 'main street');
  let toward = null;
  for (const r of mains) { const n = nearestOnPolyline(rc.x, rc.z, r.pts); if (n && (!toward || n.d < toward.d)) toward = n; }
  let entrance = { x: rc.x, z: rc.z };
  if (toward && toward.d > 0) { const k = Math.min(12, toward.d) / toward.d; entrance = { x: rc.x + (toward.x - rc.x) * k, z: rc.z + (toward.z - rc.z) * k }; }
  const gasTarget = project(GAS_LATLON.lat, GAS_LATLON.lon);
  let gas = gasTarget, gasBest = Infinity;
  for (const e of elements) {
    if (e.type !== 'node' || tagsOf(e).amenity !== 'fuel' || !nodes.has(e.id)) continue;
    const p = nodes.get(e.id); const d = dist(p.x, p.z, gasTarget.x, gasTarget.z);
    if (d < gasBest && d < 50) { gasBest = d; gas = p; }
  }

  // Addresses
  const dropped = { noRoad: 0, nameMismatch: 0, outOfRange: 0, duplicate: 0, badNumber: 0 };
  const byName = new Map();
  for (const r of roads) {
    if (!r.name) continue;
    const k = normalizeName(r.name);
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(r);
  }
  const addresses = [];
  const seen = new Set();
  for (const e of elements) {
    const t = tagsOf(e);
    if (t['addr:housenumber'] === undefined || t['addr:street'] === undefined) continue;
    let p = null;
    if (e.type === 'node') p = nodes.get(e.id) || null;
    else if (e.type === 'way') { const ring = openRing(wayPts(e).pts); if (ring.length >= 3) p = centroid(ring); }
    if (!p) continue;
    const number = String(t['addr:housenumber']).trim();
    const street = String(t['addr:street']).replace(/\s+/g, ' ').trim();
    if (!NUMBER_OK.test(number)) { dropped.badNumber++; continue; }
    if (number === '150' && normalizeName(street) === 'main street') continue; // the restaurant itself
    const id = `${number} ${street}`;
    const key = `${number} ${normalizeName(street)}`;
    if (seen.has(key)) { dropped.duplicate++; continue; }
    seen.add(key);
    if (Math.hypot(p.x, p.z) > deliverRadius) { dropped.outOfRange++; continue; }
    let best = null, bestRoad = null;
    for (const r of byName.get(normalizeName(street)) || []) {
      const n = nearestOnPolyline(p.x, p.z, r.pts);
      if (n && (!best || n.d < best.d)) { best = n; bestRoad = r; }
    }
    if (best && best.d <= snapMax) {
      const cross = best.dx * (p.z - best.z) - best.dz * (p.x - best.x);
      addresses.push({ id, number, street, x: r1(p.x), z: r1(p.z), roadId: bestRoad.id, roadX: r1(best.x), roadZ: r1(best.z), side: cross >= 0 ? 1 : -1 });
      continue;
    }
    let anyNear = false;
    for (const r of roads) { const n = nearestOnPolyline(p.x, p.z, r.pts); if (n && n.d <= snapMax) { anyNear = true; break; } }
    if (anyNear) dropped.nameMismatch++; else dropped.noRoad++;
  }

  // Intersections: nodes shared by roads with two or more different names
  const atNode = new Map();
  for (const r of roads) {
    r.nodeIds.forEach((id, i) => {
      if (id < 0) return;
      if (!atNode.has(id)) atNode.set(id, { x: r.pts[i][0], z: r.pts[i][1], names: new Set(), count: 0 });
      const a = atNode.get(id); a.count++; if (r.name) a.names.add(r.name);
    });
  }
  const intersections = [];
  for (const [nodeId, a] of atNode) {
    if (a.names.size >= 2) intersections.push({ x: r1(a.x), z: r1(a.z), names: [...a.names].sort(), nodeId });
  }

  const round = (pts) => pts.map(([x, z]) => [r1(x), r1(z)]);
  return {
    version: 1,
    origin: { ...ORIGIN },
    osmBase: String((osm && osm.osm3s && osm.osm3s.timestamp_osm_base) || ''),
    roads: roads.map((r) => ({ ...r, pts: round(r.pts) })),
    buildings: buildings.map((b) => ({ ...b, pts: round(b.pts) })),
    water: water.map((w) => ({ ...w, pts: round(w.pts) })),
    addresses,
    intersections,
    restaurant: { x: r1(rc.x), z: r1(rc.z), entrance: { x: r1(entrance.x), z: r1(entrance.z) } },
    gas: { x: r1(gas.x), z: r1(gas.z) },
    dropped,
  };
}
