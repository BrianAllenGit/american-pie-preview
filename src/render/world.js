// The town, built once from MapData: roads, buildings, mailboxes, signs, trees, the shop, the gas station, the sky.
// Everything of one kind is merged or instanced, per 800 m cell, so the camera draws only the cells in front of it.
import * as THREE from '../three.js';
import { retroMaterial } from './retro.js';
import { makeCanvasTexture, asphalt, grass, label } from './textures.js';
import { createColliders, overlaps } from '../sim/collide.js';
import { GAME_NAME } from '../config.js';
import { houseShape, houseDetails, hipRoof, roofTypeFor, fillerHouses, HOUSE_WALLS, HOUSE_ROOFS } from './houses.js';
import { centroid, signedArea, displayName, normalizeName, pointInPolygon } from '../map/project.js';

export const ROAD_Y = { service: 0.06, residential: 0.075, unclassified: 0.075, tertiary: 0.09, trunk: 0.105 };
// Depth offsets (polygon-offset units) that keep each road kind in front of the ground, and bigger roads in front of smaller ones, at any distance.
const ROAD_BIAS = { service: 2, residential: 3, unclassified: 3, tertiary: 4, trunk: 5 };
const ROAD_TINT = { trunk: 0x9a9a9e, tertiary: 0x8f8f92, unclassified: 0x87878a, residential: 0x87878a, service: 0x7d7b78 };
export const EDGE = 2000;
const PORCH_CD = 3.5;
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// Plain arrays -> BufferGeometry (non-indexed, flat normals).
function geom(pos, uv, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
// Push a triangle, flipped if needed so its normal points along hint.
function tri(out, a, b, c, hint, uvs, color) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  let p = [a, b, c], t = uvs;
  if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { p = [a, c, b]; if (uvs) t = [uvs[0], uvs[2], uvs[1]]; }
  for (const q of p) out.pos.push(q[0], q[1], q[2]);
  if (out.uv) for (const q of t || [[0, 0], [0, 0], [0, 0]]) out.uv.push(q[0], q[1]);
  if (out.col) for (let i = 0; i < 3; i++) out.col.push(color.r, color.g, color.b);
}

// Merge small indexed geometries into one non-indexed geometry (position and normal only).
function mergeGeoms(list) {
  const pos = [];
  for (const g of list) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

// The town is cut into square cells so the camera only draws what is in front of it (three.js culls each mesh by its bounds).
export const CELL = 800;
const cellKey50 = (x, z) => `${Math.floor(x / 50)},${Math.floor(z / 50)}`;
const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
// Split merged triangle arrays by the cell of each triangle's centre; returns one geometry per cell.
function chunkGeoms({ pos, uv, col }) {
  const cells = new Map();
  for (let i = 0; i < pos.length; i += 9) {
    const k = cellKey((pos[i] + pos[i + 3] + pos[i + 6]) / 3, (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3);
    let c = cells.get(k); if (!c) cells.set(k, c = { pos: [], uv: uv ? [] : null, col: col ? [] : null });
    for (let j = 0; j < 9; j++) c.pos.push(pos[i + j]);
    if (uv && uv.length) for (let j = 0; j < 6; j++) c.uv.push(uv[(i / 9) * 6 + j]);
    if (col) for (let j = 0; j < 9; j++) c.col.push(col[i + j]);
  }
  return [...cells.values()].map((c) => geom(c.pos, c.uv && c.uv.length ? c.uv : null, c.col && c.col.length ? c.col : null));
}

/** Ribbon along a polyline at height y. */
function ribbon(out, pts, width, y, vScale = 6) {
  const n = pts.length;
  if (n < 2) return;
  const half = width / 2;
  const L = [], R = [];
  let dist = 0; const vs = [0];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let nx = -dz, nz = dx, k = 1;
    if (i > 0 && i < n - 1) {
      const sx = p[0] - pts[i - 1][0], sz = p[1] - pts[i - 1][1], sl = Math.hypot(sx, sz) || 1;
      k = Math.min(2, 1 / Math.max(0.3, Math.abs((nx * -sz + nz * sx) / sl)));
    }
    L.push([p[0] + nx * half * k, y, p[1] + nz * half * k]);
    R.push([p[0] - nx * half * k, y, p[1] - nz * half * k]);
    if (i > 0) { dist += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); vs.push(dist / vScale); }
  }
  const up = [0, 1, 0];
  for (let i = 0; i < n - 1; i++) {
    tri(out, L[i], R[i], R[i + 1], up, [[0, vs[i]], [1, vs[i]], [1, vs[i + 1]]]);
    tri(out, L[i], R[i + 1], L[i + 1], up, [[0, vs[i]], [1, vs[i + 1]], [0, vs[i + 1]]]);
  }
}

// One shared siding texture with a window per tile, and its window mask for the night glow.
function sidingTextures() {
  const draw = (mask) => (ctx, w, h) => {
    ctx.fillStyle = mask ? '#000' : '#d9d2c3'; ctx.fillRect(0, 0, w, h);
    if (!mask) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; for (let y = 2; y < h; y += 3) ctx.fillRect(0, y, w, 1); }
    ctx.fillStyle = mask ? '#ffd9a0' : '#2c3640';
    ctx.fillRect(10, 9, 12, 13);
    if (!mask) { ctx.fillStyle = '#efe9dc'; ctx.fillRect(9, 8, 14, 1); ctx.fillRect(9, 22, 14, 1); ctx.fillRect(15, 9, 2, 13); }
  };
  const tex = makeCanvasTexture(32, 32, draw(false), { repeat: true });
  const glow = makeCanvasTexture(32, 32, draw(true), { repeat: true });
  return { tex, glow };
}

const HOUSE_WALLS_C = HOUSE_WALLS.map((c) => new THREE.Color(c)), HOUSE_ROOFS_C = HOUSE_ROOFS.map((c) => new THREE.Color(c));
const WALLS = ['#e8e0cc', '#f2efe8', '#a9b7bf', '#8c3b2e', '#d9c27a', '#9fae93', '#c8b8a0', '#6f7f8f'].map((c) => new THREE.Color(c));
const SHOP_WALLS = ['#a6553d', '#9a8f80', '#c9b79a'].map((c) => new THREE.Color(c));
const ROOFS = ['#3a3633', '#4b3b2f', '#2f3a36', '#5a4a3e', '#3e3e46'].map((c) => new THREE.Color(c));

function addBuilding(walls, roofs, b, { color, roof, roofType = 'gable' }) {
  let pts = b.pts;
  if (signedArea(pts) > 0) pts = [...pts].reverse();
  const h = b.height;
  const c = centroid(pts);
  const area = Math.abs(signedArea(pts));
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, bz - az);
    const hint = [(ax + bx) / 2 - c.x, 0, (az + bz) / 2 - c.z];
    const u0 = u / 4, u1 = (u + len) / 4, v1 = h / 3;
    tri(walls, [ax, 0, az], [bx, 0, bz], [bx, h, bz], hint, [[u0, 0], [u1, 0], [u1, v1]], color);
    tri(walls, [ax, 0, az], [bx, h, bz], [ax, h, az], hint, [[u0, 0], [u1, v1], [u0, v1]], color);
    u += len;
  }
  // Small four-corner houses get a gable or hip roof along their long side (roofType); a flat roofType and everything else is flat.
  let rh = h;
  if (pts.length === 4 && area < 320 && roofType !== 'flat') {
    const [p0, p1, p2, p3] = pts;
    const d01 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), d12 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const [a, bb, cc, d] = d01 >= d12 ? [p0, p1, p2, p3] : [p1, p2, p3, p0];
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const r0 = mid(d, a), r1 = mid(bb, cc);
    rh = h + Math.min(3, 1.2 + Math.min(d01, d12) * 0.28);
    const P = (p, y) => [p[0], y, p[1]];
    const out = (p) => [p[0] - c.x, 1.5, p[1] - c.z];
    const mA = mid(a, bb), mC = mid(cc, d);
    if (roofType === 'hip') {
      const hs = houseShape(pts);
      hipRoof({ pos: roofs.pos, col: roofs.col }, hs, h, rh, [roof.r, roof.g, roof.b]);
    } else {
      tri(roofs, P(a, h), P(bb, h), P(r1, rh), out(mA), null, roof);
      tri(roofs, P(a, h), P(r1, rh), P(r0, rh), out(mA), null, roof);
      tri(roofs, P(cc, h), P(d, h), P(r0, rh), out(mC), null, roof);
      tri(roofs, P(cc, h), P(r0, rh), P(r1, rh), out(mC), null, roof);
      tri(walls, P(bb, h), P(cc, h), P(r1, rh), out(mid(bb, cc)).map((v, i) => (i === 1 ? 0 : v)), [[0, h / 3], [1, h / 3], [0.5, rh / 3]], color);
      tri(walls, P(d, h), P(a, h), P(r0, rh), out(mid(d, a)).map((v, i) => (i === 1 ? 0 : v)), [[0, h / 3], [1, h / 3], [0.5, rh / 3]], color);
    }
  } else {
    const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
    let faces = [];
    try { faces = THREE.ShapeUtils.triangulateShape(contour, []); } catch { faces = []; }
    for (const [i, j, k] of faces) tri(roofs, [pts[i][0], h, pts[i][1]], [pts[j][0], h, pts[j][1]], [pts[k][0], h, pts[k][1]], [0, 1, 0], null, roof);
  }
  return rh;
}

/** An atlas of short strings on one canvas; returns the texture and a UV rect per string. */
function atlas(strings, { cellW, cellH, fg, bg, cols }) {
  const list = [...new Set(strings)];
  const rows = Math.max(1, Math.ceil(list.length / cols));
  const W = cellW * cols, H = cellH * rows;
  const tex = makeCanvasTexture(W, H, (ctx) => {
    list.forEach((s, i) => {
      const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
      ctx.fillStyle = bg; ctx.fillRect(x, y, cellW, cellH);
      ctx.strokeStyle = fg; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, cellW - 4, cellH - 4);
      ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      let size = Math.floor(cellH * 0.78);
      ctx.font = `${size}px VT323, monospace`;
      while (size > 8 && ctx.measureText(s).width > cellW - 10) { size--; ctx.font = `${size}px VT323, monospace`; }
      ctx.fillText(s, x + cellW / 2, y + cellH / 2 + 1);
    });
  });
  const rect = new Map(list.map((s, i) => {
    const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
    return [s, [x / W, 1 - (y + cellH) / H, (x + cellW) / W, 1 - y / H]];
  }));
  return { tex, rect };
}
// A vertical quad centred at (x, y, z), facing direction (fx, fz), with an atlas rect.
function plate(out, x, y, z, fx, fz, w, h, r) {
  const rx = -fz, rz = fx; // right-hand side when looking at the face
  const hw = w / 2, hh = h / 2;
  const A = [x - rx * hw, y - hh, z - rz * hw], B = [x + rx * hw, y - hh, z + rz * hw];
  const C = [x + rx * hw, y + hh, z + rz * hw], D = [x - rx * hw, y + hh, z - rz * hw];
  const hint = [fx, 0, fz];
  // (rx, rz) is the viewer's left, so A is bottom-right as seen from the front: u runs right to left
  tri(out, A, B, C, hint, [[r[2], r[1]], [r[0], r[1]], [r[0], r[3]]]);
  tri(out, A, C, D, hint, [[r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]);
}

function skyDome() {
  const g = new THREE.SphereGeometry(3200, 24, 12);
  const col = new Float32Array(g.attributes.position.count * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = -1;
  mesh.name = 'sky';
  const top = new THREE.Color(), mid = new THREE.Color(), hor = new THREE.Color(), tmp = new THREE.Color();
  const set = (k) => { // k: 0 late afternoon, 1 dusk, 2 night
    const lerp3 = (a, b, c2) => (k <= 1 ? tmp.set(a).lerp(new THREE.Color(b), k) : tmp.set(b).lerp(new THREE.Color(c2), k - 1)).clone();
    top.copy(lerp3('#5d7fb0', '#3b3f6e', '#0b0f1e'));
    mid.copy(lerp3('#c9a77a', '#a0587a', '#1a1d30'));
    hor.copy(lerp3('#f0c27a', '#f08a4b', '#2a2433'));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 3200;
      const c = y > 0.25 ? mid.clone().lerp(top, Math.min(1, (y - 0.25) / 0.6)) : hor.clone().lerp(mid, Math.max(0, y / 0.25));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.attributes.color.needsUpdate = true;
    return hor;
  };
  return { mesh, set };
}

/**
 * @returns {{group:THREE.Group, colliders, trees:{x:number,z:number,r:number}[], porch:{on(id:string):void, off(id:string):void, clear():void},
 *   setDark(d:boolean):void, setTime(min:number):void, update(t:number):void, mailboxes:{addressId:string,x:number,z:number}[],
 *   signs:{x:number,z:number,text:string}[], lights:{hemi, sun}, fog, shopDoor:{x:number,z:number,nx:number,nz:number}, isLot(x:number, z:number):boolean}}
 */
export function buildWorld(map, graph, rng, { lighter = false } = {}) {
  const group = new THREE.Group();
  group.name = 'world';
  const add = (m, name) => { m.name = name; group.add(m); return m; };
  const R = map.restaurant, ent = R.entrance;

  // Ground
  const grassTex = grass(7);
  grassTex.repeat.set(4600 / 10, 4600 / 10);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4600, 4600), retroMaterial({ map: grassTex, color: 0xb8b090 }, { snap: false }));
  ground.rotation.x = -Math.PI / 2;
  add(ground, 'ground');

  // Water
  const water = { pos: [], uv: null };
  for (const w of map.water) {
    if (w.kind === 'line') ribbon(water, w.pts, 2.6, 0.03);
    else {
      let faces = [];
      try { faces = THREE.ShapeUtils.triangulateShape(w.pts.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch { faces = []; }
      for (const [i, j, k] of faces) tri(water, [w.pts[i][0], 0.035, w.pts[i][1]], [w.pts[j][0], 0.035, w.pts[j][1]], [w.pts[k][0], 0.035, w.pts[k][1]], [0, 1, 0]);
    }
  }
  if (water.pos.length) add(new THREE.Mesh(geom(water.pos), new THREE.MeshLambertMaterial({ color: 0x1f3340, emissive: 0x0a1218 })), 'water');

  // Roads, merged by kind; Route 25 gets a double yellow line.
  const asph = asphalt(5);
  const byKind = {};
  map.roads.forEach((r, i) => {
    const out = byKind[r.kind] || (byKind[r.kind] = { pos: [], uv: [] });
    ribbon(out, r.pts, r.width, ROAD_Y[r.kind] + (i % 5) * 0.004);
  });
  for (const [kind, out] of Object.entries(byKind)) add(new THREE.Mesh(geom(out.pos, out.uv), retroMaterial({ map: asph, color: ROAD_TINT[kind] }, { snap: false, depthBias: -ROAD_BIAS[kind] })), `roads-${kind}`);
  const lines = { pos: [], uv: [] };
  for (const r of map.roads) if (r.kind === 'trunk') { ribbon(lines, offsetLine(r.pts, 0.16), 0.12, ROAD_Y.trunk + 0.02); ribbon(lines, offsetLine(r.pts, -0.16), 0.12, ROAD_Y.trunk + 0.02); }
  if (lines.pos.length) add(new THREE.Mesh(geom(lines.pos, lines.uv), (() => { const m = new THREE.MeshLambertMaterial({ color: 0xd8b13a }); m.polygonOffset = true; m.polygonOffsetFactor = -8; m.polygonOffsetUnits = -8; return m; })()), 'centre-lines');

  // Parking lot in front of the shop and the gas station apron
  const lot = { pos: [], uv: [] };
  const toMain = graph.nearestRoadPoint(ent.x, ent.z);
  const lotC = { x: (ent.x + toMain.x) / 2, z: (ent.z + toMain.z) / 2 };
  const lotDir = Math.atan2(toMain.x - ent.x, -(toMain.z - ent.z));
  const lotRect = rectPts(lotC.x, lotC.z, lotDir, 34, Math.max(14, Math.hypot(toMain.x - ent.x, toMain.z - ent.z) + 6));
  quadFill(lot, lotRect, 0.05);
  const gasRect = rectPts(map.gas.x, map.gas.z, 0, 26, 22);
  quadFill(lot, gasRect, 0.05);
  add(new THREE.Mesh(geom(lot.pos, lot.uv), retroMaterial({ map: asph, color: 0x8a8884 }, { snap: false, depthBias: -1 })), 'lots');

  // Porch lights: decoys glow on some houses after dark; the active order houses get a real light (at most 3).
  // The porch: walk from the address point toward its road until leaving the house footprint, then 1.2 m more.
  const boxes = map.buildings.map((b) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of b.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { b, x0, z0, x1, z1 }; });
  const porchById = new Map();
  const porchSpot = (a) => {
    if (porchById.has(a.id)) return porchById.get(a.id);
    let dx = a.roadX - a.x, dz = a.roadZ - a.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    let spot = { x: a.x + dx * Math.min(1.5, L * 0.5), z: a.z + dz * Math.min(1.5, L * 0.5) };
    const home = boxes.find((o) => a.x >= o.x0 && a.x <= o.x1 && a.z >= o.z0 && a.z <= o.z1 && pointInPolygon(a.x, a.z, o.b.pts));
    if (home) { const w = rayToWall(a.x, a.z, dx, dz, home.b.pts); spot = { x: w.x + dx * 1.2, z: w.z + dz * 1.2 }; }
    const s = { ...spot, face: Math.atan2(dx, dz) };
    porchById.set(a.id, s);
    return s;
  };
  // Where a mailbox stands for an address: off the road edge on the house side.
  const mailboxSpot = (a) => {
    const road = graph.roadById(a.roadId);
    const w = road ? road.width : 6;
    let dx = a.x - a.roadX, dz = a.z - a.roadZ, dl = Math.hypot(dx, dz);
    const n = graph.nearestRoadPoint(a.roadX, a.roadZ);
    if (dl < 0.5) { dx = Math.cos(n.heading) * a.side; dz = Math.sin(n.heading) * a.side; dl = 1; }
    dx /= dl; dz /= dl;
    const off = Math.min(4.9, w / 2 + 0.8);
    return { x: a.roadX + dx * off, z: a.roadZ + dz * off, n };
  };
  // Keep-out points for filler houses: every address, its porch spot and its mailbox, indexed by 50 m grid cell.
  const keepOut = new Map();
  const keepAdd = (x, z) => { const k = cellKey50(x, z); (keepOut.get(k) || keepOut.set(k, []).get(k)).push([x, z]); };
  const nearKeepOut = (x, z, r) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, pz] of keepOut.get(`${Math.floor(x / 50) + i},${Math.floor(z / 50) + j}`) || []) if (Math.hypot(px - x, pz - z) < r) return true; return false; };
  for (const a of map.addresses) { keepAdd(a.x, a.z); const p = porchSpot(a); keepAdd(p.x, p.z); const m = mailboxSpot(a); keepAdd(m.x, m.z); }

  // Buildings: the real OSM footprints, plus filler houses only where a street frontage has none (see houses.js).
  const sid = sidingTextures();
  const walls = { pos: [], uv: [], col: [] }, roofs = { pos: [], uv: null, col: [] };
  const det = { pos: [], col: [] }, driveways = { pos: [], col: [] };
  const houseSolids = [], driveZones = []; // fences and porch posts block the car; driveways keep trees out
  const realColliders = createColliders({ buildings: map.buildings, edgeRadius: EDGE });
  const placed = [];
  const roadClear = (x, z, m) => { const n = graph.nearestRoadPoint(x, z); if (!n) return true; const rd = graph.roadById(n.roadId); return n.dist >= (rd ? rd.width / 2 : 3) + m; };
  const freeSpot = (x, z, r, pts) => Math.hypot(x, z) < EDGE - 120 && !nearKeepOut(x, z, r + 2) && pts.every(([px, pz]) => roadClear(px, pz, 4) && !nearKeepOut(px, pz, 4)) && !pointInPolygon(x, z, lotRect) && !pointInPolygon(x, z, gasRect)
    && Math.hypot(x - R.x, z - R.z) > 30 && roadClear(x, z, 9) && !overlaps(realColliders, x, z, r)
    && !map.water.some((w) => w.kind === 'area' && pointInPolygon(x, z, w.pts)) && !placed.some((f) => Math.hypot(f.cx - x, f.cz - z) < r * 1.6);
  const filler = lighter ? [] : fillerHouses(map.roads, { free: (x, z, r, pts) => { const ok = freeSpot(x, z, r, pts); if (ok) placed.push({ cx: x, cz: z }); return ok; }, rng, cap: 420 });
  const allBuildings = [...map.buildings, ...filler];
  let shop = null;
  for (const b of allBuildings) {
    if (!b.filler && pointInPolygon(R.x, R.z, b.pts) && !shop) { shop = b; continue; }
    const h = hashStr(b.id);
    const big = b.height >= 9;
    const hs = big ? null : houseShape(b.pts);
    const roofType = hs ? roofTypeFor(b.id) : 'flat';
    const wallColor = big ? SHOP_WALLS[h % SHOP_WALLS.length] : HOUSE_WALLS_C[h % HOUSE_WALLS_C.length];
    const roofColor = big ? ROOFS[(h >>> 8) % ROOFS.length] : HOUSE_ROOFS_C[(h >>> 8) % HOUSE_ROOFS_C.length];
    const rh = addBuilding(walls, roofs, b, { color: wallColor, roof: roofColor, roofType });
    if (hs) {
      const toRoad = graph.nearestRoadPoint(hs.cx, hs.cz);
      if (toRoad) { const rd = graph.roadById(toRoad.roadId); const r = houseDetails(det, driveways, hs, { id: b.id, h: b.height, rh, roofType, toRoad, roadHalf: rd ? rd.width / 2 : 3 }); houseSolids.push(...r.solids); driveZones.push(...r.zones); }
    }
  }
  const wallMat = retroMaterial({ map: sid.tex, vertexColors: true, emissiveMap: sid.glow, emissive: 0xffc080, emissiveIntensity: 0 });
  const chunked = (name, arrays, mat) => { for (const g of chunkGeoms(arrays)) add(new THREE.Mesh(g, mat), name); };
  chunked('buildings', walls, wallMat);
  chunked('roofs', roofs, retroMaterial({ vertexColors: true }));
  chunked('house-details', det, retroMaterial({ vertexColors: true }));
  chunked('driveways', driveways, retroMaterial({ vertexColors: true }, { snap: false, depthBias: -1.5 }));

  // The shop: its own brick, a lit window, our own sign facing Main Street.
  if (shop) {
    const sw = { pos: [], uv: [], col: [] }, sr = { pos: [], uv: null, col: [] };
    addBuilding(sw, sr, { ...shop, height: 6 }, { color: new THREE.Color('#9c4a36'), roof: new THREE.Color('#2e2a28') });
    add(new THREE.Mesh(geom(sw.pos, sw.uv, sw.col), retroMaterial({ map: sid.tex, vertexColors: true, emissiveMap: sid.glow, emissive: 0xffb060, emissiveIntensity: 0.5 })), 'shop');
    add(new THREE.Mesh(geom(sr.pos, null, sr.col), retroMaterial({ vertexColors: true })), 'shop-roof');
  }
  const face = { x: ent.x - R.x, z: ent.z - R.z };
  const fl = Math.hypot(face.x, face.z) || 1; face.x /= fl; face.z /= fl;
  const wallHit = shop ? rayToWall(R.x, R.z, face.x, face.z, shop.pts) : { x: ent.x, z: ent.z };
  const signTex = label(GAME_NAME, { fg: '#c8312a', bg: '#f3e9d2', w: 256, h: 64 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(wallHit.x + face.x * 0.15, 4.6, wallHit.z + face.z * 0.15);
  sign.rotation.y = Math.atan2(face.x, face.z);
  add(sign, 'shop-sign');
  const shopWindow = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.6), new THREE.MeshBasicMaterial({ color: 0xffd28a }));
  shopWindow.position.set(wallHit.x + face.x * 0.12 + face.z * 2.2, 1.7, wallHit.z + face.z * 0.12 - face.x * 2.2);
  shopWindow.rotation.y = sign.rotation.y;
  add(shopWindow, 'shop-window');
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.1), new THREE.MeshBasicMaterial({ color: 0x6b4a2b }));
  door.position.set(wallHit.x + face.x * 0.12 - face.z * 1.2, 1.05, wallHit.z + face.z * 0.12 + face.x * 1.2);
  door.rotation.y = sign.rotation.y;
  add(door, 'shop-door');
  // A frame, a lit glass pane and an OPEN sign, so the door reads as a door from the lot
  const onDoor = (w, h, m, up, out, name) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(door.position.x + face.x * out, up, door.position.z + face.z * out); o.rotation.y = sign.rotation.y; add(o, name); return o; };
  onDoor(1.34, 2.3, new THREE.MeshBasicMaterial({ color: 0xece4d4 }), 1.15, -0.02, 'shop-door-frame');
  onDoor(0.8, 1.2, new THREE.MeshBasicMaterial({ color: 0xffd28a }), 1.35, 0.03, 'shop-door-glass');
  onDoor(0.5, 0.2, new THREE.MeshBasicMaterial({ map: label('OPEN', { fg: '#f3e9d2', bg: '#c8312a', w: 64, h: 24 }) }), 1.9, 0.04, 'shop-door-open');
  // Kyle is not out here any more: he stands behind the counter inside (render/shop.js). The door below is the way in.
  const shopDoor = { x: door.position.x, z: door.position.z, nx: face.x, nz: face.z };

  // Gas station: canopy on four posts, two pumps. Our own plain signage, no brand.
  const canopy = new THREE.Group(); canopy.name = 'gas';
  const cMat = retroMaterial({ color: 0xd8d2c4 }), pMat = retroMaterial({ color: 0x8a2b23 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.8, 9), cMat); roof.position.set(map.gas.x, 4.6, map.gas.z); canopy.add(roof);
  const pumps = [];
  for (const [dx, dz] of [[-5, -3.6], [5, -3.6], [-5, 3.6], [5, 3.6]]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 4.2, 6), cMat); post.position.set(map.gas.x + dx, 2.1, map.gas.z + dz); canopy.add(post); pumps.push({ x: map.gas.x + dx, z: map.gas.z + dz, r: 0.3 }); }
  for (const dx of [-2, 2]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.5, 0.5), pMat); p.position.set(map.gas.x + dx, 0.75, map.gas.z); canopy.add(p); pumps.push({ x: map.gas.x + dx, z: map.gas.z, r: 0.6 }); }
  const gasSign = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.7), new THREE.MeshBasicMaterial({ map: label('GAS  $1.19', { fg: '#14110f', bg: '#f3e9d2', w: 192, h: 32 }), side: THREE.DoubleSide }));
  gasSign.position.set(map.gas.x, 4.6, map.gas.z + 4.55);
  canopy.add(gasSign);
  group.add(canopy);

  // Mailboxes with house number plates
  const mailboxes = [];
  const numAtlas = atlas(map.addresses.map((a) => a.number), { cellW: 48, cellH: 24, fg: '#14110f', bg: '#f3e9d2', cols: 20 });
  const plates = { pos: [], uv: [] };
  const boxM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.24, 0.5), retroMaterial({ color: 0x2b2b30 }), Math.max(1, map.addresses.length));
  const postM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), retroMaterial({ color: 0x6b5236 }), Math.max(1, map.addresses.length));
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s1 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  map.addresses.forEach((a, i) => {
    const { x: mx, z: mz, n } = mailboxSpot(a);
    mailboxes.push({ addressId: a.id, x: mx, z: mz });
    const yaw = n.heading;
    q.setFromAxisAngle(up, -yaw);
    mtx.compose(new THREE.Vector3(mx, 0.55, mz), q, s1); postM.setMatrixAt(i, mtx);
    mtx.compose(new THREE.Vector3(mx, 1.2, mz), q, s1); boxM.setMatrixAt(i, mtx);
    const r = numAtlas.rect.get(a.number);
    const ax = Math.sin(yaw), az = -Math.cos(yaw);
    // two plates under the box, readable from both directions along the road
    plate(plates, mx + ax * 0.06, 0.82, mz + az * 0.06, ax, az, 0.56, 0.28, r);
    plate(plates, mx - ax * 0.06, 0.82, mz - az * 0.06, -ax, -az, 0.56, 0.28, r);
  });
  add(boxM, 'mailboxes'); add(postM, 'mailbox-posts');
  if (plates.pos.length) add(new THREE.Mesh(geom(plates.pos, plates.uv), new THREE.MeshLambertMaterial({ map: numAtlas.tex, emissive: 0x111111 })), 'house-numbers');

  // Street signs at intersections with two or more names
  const signs = [];
  const sigNames = [];
  for (const it of map.intersections) for (const nm of it.names) sigNames.push(displayName(nm));
  const nameAtlas = atlas(sigNames, { cellW: 160, cellH: 24, fg: '#f3e9d2', bg: '#1f5a32', cols: 6 });
  const blades = { pos: [], uv: [] };
  const sPost = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 5), retroMaterial({ color: 0x8a8a8a }), Math.max(1, map.intersections.length));
  map.intersections.forEach((it, i) => {
    const n = graph.nearestRoadPoint(it.x + 0.01, it.z + 0.01);
    const r0 = graph.roadById(n.roadId);
    const corner = { x: it.x + Math.cos(n.heading) * ((r0 ? r0.width / 2 : 3) + 1.5), z: it.z + Math.sin(n.heading) * ((r0 ? r0.width / 2 : 3) + 1.5) };
    mtx.compose(new THREE.Vector3(corner.x, 1.4, corner.z), new THREE.Quaternion(), s1); sPost.setMatrixAt(i, mtx);
    it.names.slice(0, 3).forEach((nm, k) => {
      const road = map.roads.find((r) => r.name === nm && r.nodeIds.includes(it.nodeId));
      let h = n.heading;
      if (road) { const j = road.nodeIds.indexOf(it.nodeId); const a = road.pts[Math.max(0, j - 1)], b = road.pts[Math.min(road.pts.length - 1, j + 1)]; h = Math.atan2(b[0] - a[0], -(b[1] - a[1])); }
      // a blade runs along its street, so its faces look across the street
      const fx = Math.cos(h), fz = Math.sin(h);
      const r = nameAtlas.rect.get(displayName(nm));
      plate(blades, corner.x + fx * 0.02, 2.6 + k * 0.2, corner.z + fz * 0.02, fx, fz, 1.5, 0.22, r);
      plate(blades, corner.x - fx * 0.02, 2.6 + k * 0.2, corner.z - fz * 0.02, -fx, -fz, 1.5, 0.22, r);
    });
    signs.push({ x: corner.x, z: corner.z, text: it.names.map(displayName).join(' and ') });
  });
  add(sPost, 'sign-posts');
  if (blades.pos.length) add(new THREE.Mesh(geom(blades.pos, blades.uv), new THREE.MeshLambertMaterial({ map: nameAtlas.tex, emissive: 0x0c160f })), 'street-signs');

  // Edge of town: ROAD CLOSED barriers where roads leave the 2000 m circle
  const barrierPolys = [];
  const barriers = { pos: [], uv: [] };
  const closedTex = makeCanvasTexture(64, 16, (ctx) => {
    for (let x = -16; x < 64; x += 8) { ctx.fillStyle = (x / 8) % 2 ? '#f3e9d2' : '#d4561f'; ctx.beginPath(); ctx.moveTo(x, 16); ctx.lineTo(x + 8, 0); ctx.lineTo(x + 16, 0); ctx.lineTo(x + 8, 16); ctx.fill(); }
  });
  const closedLabel = label('ROAD CLOSED', { fg: '#14110f', bg: '#f3e9d2', w: 128, h: 24 });
  const labelPlates = { pos: [], uv: [] };
  for (const r of map.roads) for (const end of [0, r.pts.length - 1]) {
    const p = r.pts[end];
    if (Math.hypot(p[0], p[1]) < EDGE - 1) continue;
    const ux = -p[0] / Math.hypot(p[0], p[1]), uz = -p[1] / Math.hypot(p[0], p[1]); // inward
    const bx = p[0] + ux * 4, bz = p[1] + uz * 4;
    const w = r.width + 2;
    const rect = rectPts(bx, bz, Math.atan2(ux, -uz), w, 0.4);
    barrierPolys.push({ id: `barrier-${r.id}-${end}`, pts: rect, height: 1.2 });
    const tx = -uz, tz = ux;
    plate(barriers, bx - ux * 0.21, 1.0, bz - uz * 0.21, -ux, -uz, w, 0.35, [0, 0, w / 2, 1]);
    plate(barriers, bx + ux * 0.21, 1.0, bz + uz * 0.21, ux, uz, w, 0.35, [0, 0, w / 2, 1]);
    plate(labelPlates, bx + ux * 0.22, 1.45, bz + uz * 0.22, ux, uz, 2.2, 0.42, [0, 0, 1, 1]);
    void tx; void tz;
  }
  closedTex.wrapS = THREE.RepeatWrapping;
  if (barriers.pos.length) {
    add(new THREE.Mesh(geom(barriers.pos, barriers.uv), new THREE.MeshLambertMaterial({ map: closedTex, side: THREE.DoubleSide })), 'barriers');
    add(new THREE.Mesh(geom(labelPlates.pos, labelPlates.uv), new THREE.MeshLambertMaterial({ map: closedLabel })), 'barrier-labels');
  }

  // Trees: fall colours, never within 6 m of a road, never in a building, the shop lot or the gas apron.
  barrierPolys.push(...houseSolids);
  const preColliders = createColliders({ buildings: [...allBuildings, ...barrierPolys], edgeRadius: EDGE });
  const trees = [];
  const inLot = (x, z) => pointInPolygon(x, z, lotRect) || pointInPolygon(x, z, gasRect);
  const clearOfRoads = (x, z) => { const n = graph.nearestRoadPoint(x, z); if (!n) return true; const rd = graph.roadById(n.roadId); return n.dist >= (rd ? rd.width / 2 : 3) + 6; };
  const target = lighter ? 1600 : 4800;
  for (let tries = 0; trees.length < target && tries < target * 8; tries++) {
    const ang = rng.next() * Math.PI * 2, rad = Math.sqrt(rng.next()) * (EDGE - 15);
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
    if (inLot(x, z) || !clearOfRoads(x, z) || overlaps(preColliders, x, z, 2.5) || driveZones.some((d) => Math.abs(d.x - x) < d.r && Math.abs(d.z - z) < d.r && pointInPolygon(x, z, d.pts))) continue;
    if (map.water.some((w) => w.kind === 'area' && pointInPolygon(x, z, w.pts))) continue;
    trees.push({ x, z, r: 0.4 });
  }
  const ring = [];
  const ringStep = lighter ? 12 : 7;
  for (let a = 0; a < Math.PI * 2; a += ringStep / EDGE) for (const off of lighter ? [6] : [5, 12, 20]) ring.push({ x: Math.cos(a + off) * (EDGE + off), z: Math.sin(a + off) * (EDGE + off) });
  const all = [...trees.map((t) => ({ ...t, ring: false })), ...ring.map((t) => ({ ...t, ring: true }))];
  // Five tree shapes (round, tall oval, pine, two-tier spruce, small ornamental), each its own instanced mesh with per-tree colour.
  const LEAVES = ['#c8541e', '#a8321c', '#e0a030', '#d27a28', '#7a8a2a', '#b8401a', '#d8b040', '#9a2a1a', '#e8b84a', '#c06a20', '#6f7a2a', '#8a3a1a'].map((c) => new THREE.Color(c));
  const BRIGHT = ['#d8421e', '#e8a020', '#b8201a', '#e0c040'].map((c) => new THREE.Color(c));
  const PINES = ['#2c4a30', '#365a3a', '#27402c'].map((c) => new THREE.Color(c));
  const kind = all.map(() => { const r = rng.next(); return r < 0.34 ? 'round' : r < 0.5 ? 'oval' : r < 0.68 ? 'pine' : r < 0.82 ? 'spruce' : 'small'; });
  const cnt = (k) => Math.max(1, kind.filter((x) => x === k).length);
  const spruceGeo = mergeGeoms([new THREE.ConeGeometry(1, 0.6, 6).translate(0, 0.2, 0), new THREE.ConeGeometry(0.68, 0.55, 6).translate(0, 0.62, 0)]);
  const GEOS = { leafy: new THREE.IcosahedronGeometry(1, 0), pine: new THREE.ConeGeometry(1, 1, 6), spruce: spruceGeo, trunk: new THREE.CylinderGeometry(0.22, 0.32, 1, 4, 1, true) };
  const MATS = Object.fromEntries(Object.keys(GEOS).map((k) => [k, retroMaterial({ color: k === 'trunk' ? 0x4a3727 : 0xffffff })]));
  const jitter = (c, l) => c.clone().offsetHSL((rng.next() - 0.5) * 0.02, 0, (rng.next() - 0.5) * l);
  const buckets = new Map(); // cell -> kind -> [{m, c}]
  const shapeCount = { round: 0, oval: 0, pine: 0, spruce: 0, small: 0 };
  const MESH = { round: 'leafy', oval: 'leafy', small: 'leafy', pine: 'pine', spruce: 'spruce', trunk: 'trunk' };
  const put = (t, k, m, c) => { if (k !== 'trunk') shapeCount[k]++; const mk = MESH[k], ck = cellKey(t.x, t.z); let cell = buckets.get(ck); if (!cell) buckets.set(ck, cell = {}); (cell[mk] || (cell[mk] = [])).push({ m: m.clone(), c }); };
  all.forEach((t, i) => {
    const k = kind[i], hgt = (k === 'small' ? 3.2 : 6) + rng.next() * (k === 'small' ? 1.8 : 8);
    q.setFromAxisAngle(up, rng.next() * 6);
    const th = k === 'pine' ? hgt * 0.3 : k === 'spruce' ? hgt * 0.22 : k === 'small' ? hgt * 0.5 : hgt * 0.45;
    mtx.compose(new THREE.Vector3(t.x, th / 2, t.z), new THREE.Quaternion(), new THREE.Vector3(k === 'small' ? 0.7 : 1, th, k === 'small' ? 0.7 : 1)); put(t, 'trunk', mtx, null);
    if (k === 'pine') { mtx.compose(new THREE.Vector3(t.x, th + (hgt - th) / 2, t.z), q, new THREE.Vector3(hgt * 0.28, hgt - th, hgt * 0.28)); put(t, k, mtx, jitter(PINES[Math.floor(rng.next() * 3)], 0.06)); }
    else if (k === 'spruce') { mtx.compose(new THREE.Vector3(t.x, th + (hgt - th) * 0.5, t.z), q, new THREE.Vector3(hgt * 0.26, hgt - th, hgt * 0.26)); put(t, k, mtx, jitter(PINES[Math.floor(rng.next() * 3)], 0.06)); }
    else if (k === 'oval') { const cr = hgt * 0.24; mtx.compose(new THREE.Vector3(t.x, th + cr * 1.5, t.z), q, new THREE.Vector3(cr, cr * 1.6, cr)); put(t, k, mtx, jitter(LEAVES[Math.floor(rng.next() * LEAVES.length)], 0.08)); }
    else if (k === 'small') { const cr = hgt * 0.34; mtx.compose(new THREE.Vector3(t.x, th + cr * 0.7, t.z), q, new THREE.Vector3(cr, cr * 0.8, cr)); put(t, k, mtx, jitter(BRIGHT[Math.floor(rng.next() * BRIGHT.length)], 0.06)); }
    else { const cr = hgt * 0.32; mtx.compose(new THREE.Vector3(t.x, th + cr * 0.8, t.z), q, new THREE.Vector3(cr, cr * 0.9, cr)); put(t, k, mtx, jitter(LEAVES[Math.floor(rng.next() * LEAVES.length)], 0.08)); }
  });
  for (const cell of buckets.values()) for (const [k, list] of Object.entries(cell)) {
    const m = new THREE.InstancedMesh(GEOS[k], MATS[k], list.length);
    list.forEach((e, n) => { m.setMatrixAt(n, e.m); if (e.c) m.setColorAt(n, e.c); });
    m.computeBoundingSphere();
    add(m, k === 'trunk' ? 'tree-trunks' : `trees-${k}`);
  }

  // Streetlights every 60 m on Main Street
  const lamps = [];
  for (const r of map.roads) {
    if (normalizeName(r.name) !== 'main street') continue;
    let acc = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      for (let d = (60 - acc) % 60; d < L; d += 60) {
        const t = d / L, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        lamps.push({ x: x + nx * (r.width / 2 + 1.2), z: z + nz * (r.width / 2 + 1.2), hx: -nx, hz: -nz });
      }
      acc = (acc + L) % 60;
    }
  }
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 7, 5), retroMaterial({ color: 0x6a6a6a }), Math.max(1, lamps.length));
  const lampMat = new THREE.MeshLambertMaterial({ color: 0x9a9a8a, emissive: 0xffd08a, emissiveIntensity: 0 });
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.2, 0.35), lampMat, Math.max(1, lamps.length));
  lamps.forEach((l, i) => {
    mtx.compose(new THREE.Vector3(l.x, 3.5, l.z), new THREE.Quaternion(), s1); poles.setMatrixAt(i, mtx);
    mtx.compose(new THREE.Vector3(l.x + l.hx * 1.0, 6.9, l.z + l.hz * 1.0), new THREE.Quaternion(), s1); heads.setMatrixAt(i, mtx);
  });
  poles.count = lamps.length; heads.count = lamps.length;
  add(poles, 'streetlight-poles'); add(heads, 'streetlight-heads');
  for (const l of lamps) trees.push({ x: l.x, z: l.z, r: 0.25 });

  const decoyIdx = map.addresses.map((a, i) => (hashStr(a.id) % 100 < 14 ? i : -1)).filter((i) => i >= 0);
  const decoyMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const decoys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.3, 0.25), decoyMat, Math.max(1, decoyIdx.length));
  decoyIdx.forEach((ai, k) => { const p = porchSpot(map.addresses[ai]); mtx.compose(new THREE.Vector3(p.x, 2.3, p.z), new THREE.Quaternion(), s1); decoys.setMatrixAt(k, mtx); });
  decoys.count = decoyIdx.length;
  add(decoys, 'porch-decoys');
  const pool = [0, 1, 2].map((i) => {
    const g = new THREE.Group(); g.name = `porch-${i}`; g.visible = false;
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
    bulb.position.y = 2.3; g.add(bulb);
    const light = new THREE.PointLight(0xffc878, 0, 16, 1.6); light.position.y = 2.2; g.add(light);
    group.add(g);
    return { g, light, id: null };
  });
  let dark = false;
  const porch = {
    on(addressId) {
      if (pool.some((p) => p.id === addressId)) return;
      const slot = pool.find((p) => p.id === null);
      const a = map.addresses.find((x) => x.id === addressId);
      if (!slot || !a) return;
      const p = porchSpot(a);
      slot.id = addressId; slot.g.position.set(p.x, 0, p.z); slot.g.visible = dark; slot.light.intensity = dark ? PORCH_CD : 0;
    },
    off(addressId) { for (const p of pool) if (p.id === addressId) { p.id = null; p.g.visible = false; p.light.intensity = 0; } },
    clear() { for (const p of pool) { p.id = null; p.g.visible = false; p.light.intensity = 0; } },
    active: () => pool.filter((p) => p.id).map((p) => p.id),
  };

  // Sky, light and fog over the shift: golden at 4 PM, sunset at 5:30, dark at 6.
  const sky = skyDome();
  add(sky.mesh, 'sky');
  const hemi = new THREE.HemisphereLight(0xffe8c8, 0x3a3020, 1.2); group.add(hemi);
  const sun = new THREE.DirectionalLight(0xffc890, 1.6); sun.position.set(-600, 300, 400); group.add(sun);
  const fog = new THREE.FogExp2(0xf0c27a, 0.0028);
  const setDark = (d) => {
    dark = d;
    wallMat.emissiveIntensity = d ? 0.55 : 0;
    lampMat.emissiveIntensity = d ? 1.4 : 0;
    decoyMat.color.set(d ? 0xd8b070 : 0x000000);
    for (const p of pool) { p.g.visible = d && !!p.id; p.light.intensity = d && p.id ? PORCH_CD : 0; }
  };
  const setTime = (min) => {
    const k = min <= 960 ? 0 : min < 1050 ? (min - 960) / 90 : min < 1110 ? 1 + (min - 1050) / 60 : 2; // 0 golden, 1 sunset, 2 night
    const hor = sky.set(Math.min(2, k));
    fog.color.copy(hor);
    fog.density = 0.0024 + Math.min(2, k) * 0.0011;
    const day = Math.max(0, 1 - k / 1.6);
    sun.intensity = 1.7 * day;
    sun.color.set(k < 1 ? 0xffd2a0 : 0xff9a60);
    // dusk keeps a floor of sky and bounce light so wall colours still read (they were black silhouettes at 6 PM)
    hemi.intensity = 0.62 + 0.8 * Math.max(0, 1 - k / 2);
    hemi.color.set(k < 1.3 ? 0xffe8c8 : 0xa0a8d0);
    hemi.groundColor.set(k < 1.3 ? 0x3a3020 : 0x3a3646);
  };
  setTime(960);

  const colliders = createColliders({ buildings: [...allBuildings, ...barrierPolys], trees: [...trees, ...pumps], edgeRadius: EDGE });
  const isLot = (x, z) => inLot(x, z);
  const update = () => {};
  const addrById = new Map(map.addresses.map((a) => [a.id, a]));
  const porchFor = (addressId) => { const a = addrById.get(addressId); return a ? porchSpot(a) : null; };
  return { group, colliders, trees, treeShapes: shapeCount, houseSolids, driveZones, filler, fillerCount: filler.length, realBuildingCount: map.buildings.length, porch, setDark, setTime, update, mailboxes, signs, lights: { hemi, sun }, fog, shopDoor, isLot, lamps, porchFor };
}

function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - (dz / l) * d, p[1] + (dx / l) * d];
  });
}
function rectPts(cx, cz, heading, w, l) {
  const fx = Math.sin(heading), fz = -Math.cos(heading), rx = -fz, rz = fx;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + rx * a * w / 2 + fx * b * l / 2, cz + rz * a * w / 2 + fz * b * l / 2]);
}
function quadFill(out, r, y) {
  const P = r.map(([x, z]) => [x, y, z]);
  const uv = r.map(([x, z]) => [x / 6, z / 6]);
  tri(out, P[0], P[1], P[2], [0, 1, 0], [uv[0], uv[1], uv[2]]);
  tri(out, P[0], P[2], P[3], [0, 1, 0], [uv[0], uv[2], uv[3]]);
}
function rayToWall(ox, oz, dx, dz, pts) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - ox) * ez - (az - oz) * ex) / den, u = ((ax - ox) * dz - (az - oz) * dx) / den;
    if (t >= 0 && u >= 0 && u <= 1 && (!best || t < best.t)) best = { t, x: ox + dx * t, z: oz + dz * t };
  }
  return best || { x: ox, z: oz };
}
