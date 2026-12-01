// "Town of Monroe Street Map, 2004 Edition": drawn from MapData at runtime on any 2D canvas context.
// No player marker, ever, unless the easy map setting passes a pencil dot.
import { gridRef, streetIndex } from '../map/graph.js';
import { normalizeName, displayName, polylineLength } from '../map/project.js';
import { GAME_NAME } from '../config.js';

export const SPAN = 4000; // metres shown, -2000 to 2000 on both axes
export const TITLE = 'Town of Monroe Street Map, 2004 Edition';
export const CREDIT = 'Map data © OpenStreetMap contributors, ODbL (openstreetmap.org/copyright)';
const STYLE = {
  trunk: { w: 7, fill: '#c9573a', casing: '#5a2a1a' },
  tertiary: { w: 5.5, fill: '#e7c45e', casing: '#6a5420' },
  unclassified: { w: 4, fill: '#fbf6ea', casing: '#7a705e' },
  residential: { w: 4, fill: '#fbf6ea', casing: '#7a705e' },
  service: { w: 1.6, fill: '#bdb4a2', casing: null },
};
const CHAR_W = 0.56; // VT323 advance per em, near enough
export const MAP_SIZE = 2048;
export const labelFont = (size) => Math.round(size / 110);

// Separating axis test for two oriented rectangles {x, z, angle, w, h} (w along the angle).
function corners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle), hw = b.w / 2, hh = b.h / 2;
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([u, v]) => [b.x + u * c - v * s, b.z + u * s + v * c]);
}
export function boxesOverlap(a, b) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2) return false;
  const A = corners(a), B = corners(b);
  for (const poly of [A, B]) for (let i = 0; i < 4; i++) {
    const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % 4];
    const nx = -(z2 - z1), nz = x2 - x1;
    const proj = (P) => P.map(([x, z]) => x * nx + z * nz);
    const pa = proj(A), pb = proj(B);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

/**
 * Greedy label placement: longest streets first; each tries several spots along its longest pieces and skips
 * any spot whose box overlaps a placed label. Boxes are in metres. scale is canvas pixels per metre.
 */
export function placeLabels(map, scale, { fontPx = 13 } = {}) {
  const groups = new Map();
  for (const r of map.roads) {
    if (!r.name) continue;
    const k = normalizeName(r.name);
    if (!groups.has(k)) groups.set(k, { name: displayName(r.name), pieces: [], length: 0 });
    const g = groups.get(k); const L = polylineLength(r.pts);
    g.pieces.push({ pts: r.pts, L }); g.length += L;
  }
  const order = [...groups.values()].sort((a, b) => b.length - a.length);
  const placed = [];
  const h = (fontPx * 1.1) / scale;
  for (const g of order) {
    const w = (g.name.length * fontPx * CHAR_W + 6) / scale;
    const want = g.length > 1500 ? 2 : 1;
    let got = 0;
    const pieces = [...g.pieces].sort((a, b) => b.L - a.L).slice(0, 6);
    const fracs = [0.5, 0.3, 0.7, 0.15, 0.85, 0.4, 0.6, 0.05, 0.95, 0.22, 0.78, 0.35, 0.65, 0.1, 0.9];
    // along the road first, then nudged just off it, then flat as a last resort
    outer: for (const mode of ['on', 'off', 'flat']) for (const frac of fracs) for (const p of pieces) {
      const spot = pointAt(p.pts, p.L * frac);
      if (!spot || Math.abs(spot.x) > SPAN / 2 - 60 || Math.abs(spot.z) > SPAN / 2 - 60) continue;
      let angle = mode === 'flat' ? 0 : spot.angle;
      if (angle > Math.PI / 2) angle -= Math.PI; else if (angle < -Math.PI / 2) angle += Math.PI; // keep text upright
      for (const side of mode === 'off' ? [1, -1] : [0]) {
        const nx = -Math.sin(angle) * h * 0.9 * side, nz = Math.cos(angle) * h * 0.9 * side;
        const box = { name: g.name, x: spot.x + nx, z: spot.z + nz, angle, w, h };
        if (placed.some((b) => boxesOverlap(b, box))) continue;
        if (placed.some((b) => b.name === g.name && Math.hypot(b.x - box.x, b.z - box.z) < 900)) continue;
        placed.push(box); got++;
        if (got >= want) break outer;
      }
    }
  }
  return placed;
}

function pointAt(pts, d) {
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (acc + L >= d && L > 0) { const t = (d - acc) / L; return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, angle: Math.atan2(bz - az, bx - ax) }; }
    acc += L;
  }
  return null;
}

/**
 * Draw the paper map. view: {size} is the square map area in pixels; the index panel goes to its right.
 * @param {CanvasRenderingContext2D} ctx
 */
export function drawPaperMap(ctx, map, graph, { easyMapDot = null, size = MAP_SIZE, panelW = 640, labels = null, beacon = null } = {}) {
  void graph;
  const scale = size / SPAN;
  const X = (x) => (x + SPAN / 2) * scale, Y = (z) => (z + SPAN / 2) * scale;
  const W = size + panelW, H = size;
  // paper
  ctx.fillStyle = '#efe3c6'; ctx.fillRect(0, 0, W, H);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  ctx.fillStyle = 'rgba(120,90,50,0.06)';
  for (let i = 0; i < 2500; i++) ctx.fillRect(rnd() * W, rnd() * H, 2, 2);
  // water
  ctx.fillStyle = '#9fc0cf'; ctx.strokeStyle = '#7aa0b4';
  for (const w of map.water) {
    ctx.beginPath();
    w.pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z))));
    if (w.kind === 'area') { ctx.closePath(); ctx.fill(); } else { ctx.lineWidth = 2.5; ctx.stroke(); }
  }
  // grid
  ctx.strokeStyle = 'rgba(60,90,140,0.35)'; ctx.lineWidth = 1.5;
  ctx.fillStyle = '#3c5a8c'; ctx.font = `${Math.round(size / 55)}px VT323, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i <= 8; i++) {
    const p = i * (size / 8);
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    if (i < 8) {
      const c = 'ABCDEFGH'[i], m = p + size / 16;
      ctx.fillText(c, m, 14); ctx.fillText(c, m, size - 14);
      ctx.fillText(String(i + 1), 12, m); ctx.fillText(String(i + 1), size - 12, m);
    }
  }
  // roads: casings first, then fills, by class
  const order = ['service', 'residential', 'unclassified', 'tertiary', 'trunk'];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const path = (r) => { ctx.beginPath(); r.pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Y(z)) : ctx.moveTo(X(x), Y(z)))); };
  for (const pass of ['casing', 'fill']) for (const k of order) {
    const st = STYLE[k];
    if (pass === 'casing' && !st.casing) continue;
    ctx.strokeStyle = pass === 'casing' ? st.casing : st.fill;
    ctx.lineWidth = pass === 'casing' ? st.w + 2 : st.w;
    for (const r of map.roads) if (r.kind === k) { path(r); ctx.stroke(); }
  }
  // labels
  const fontPx = labelFont(size);
  const placed = labels || placeLabels(map, scale, { fontPx });
  ctx.font = `${fontPx}px VT323, monospace`; ctx.fillStyle = '#1e1a16'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const l of placed) {
    ctx.save(); ctx.translate(X(l.x), Y(l.z)); ctx.rotate(l.angle);
    ctx.strokeStyle = 'rgba(239,227,198,0.85)'; ctx.lineWidth = 3; ctx.strokeText(l.name, 0, 0);
    ctx.fillText(l.name, 0, 0); ctx.restore();
  }
  // The game's restaurant (GAME_NAME): a red star; the gas station: a pump
  const sx = X(map.restaurant.x), sy = Y(map.restaurant.z), R = size / 90;
  ctx.fillStyle = '#c8312a'; ctx.strokeStyle = '#5a1410'; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.45 : R; ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.font = `${fontPx + 2}px VT323, monospace`; ctx.fillStyle = '#5a1410'; ctx.textAlign = 'left';
  ctx.fillText(GAME_NAME, sx + R * 1.3, sy - R * 0.9);
  const gx = X(map.gas.x), gy = Y(map.gas.z);
  ctx.fillStyle = '#2a4a6a'; ctx.fillRect(gx - R * 0.45, gy - R * 0.6, R * 0.9, R * 1.2); ctx.fillStyle = '#efe3c6'; ctx.fillRect(gx - R * 0.3, gy - R * 0.45, R * 0.6, R * 0.35);
  ctx.fillStyle = '#2a4a6a'; ctx.fillText('Gas', gx + R * 0.8, gy + R * 0.9);
  // the sky beacon's target, when that setting is on: gold rings around where the light column stands
  if (beacon) {
    const bx = X(beacon.x), by = Y(beacon.z);
    ctx.strokeStyle = '#b8801a'; ctx.lineWidth = 3;
    for (const k of [0.9, 1.6]) { ctx.beginPath(); ctx.arc(bx, by, R * k, 0, Math.PI * 2); ctx.stroke(); }
    ctx.font = `${fontPx + 2}px VT323, monospace`; ctx.fillStyle = '#6a4a0a'; ctx.textAlign = 'left';
    const text = `Beacon: ${beacon.label}`, tw = ctx.measureText(text).width;
    // keep the label inside the map: put it to the left of the rings when it would run off the right edge
    const right = bx + R * 1.9 + tw <= size - 8;
    ctx.textAlign = right ? 'left' : 'right';
    ctx.fillText(text, right ? bx + R * 1.9 : bx - R * 1.9, Math.min(size - 8, Math.max(fontPx + 8, by + R * 0.3)));
    ctx.textAlign = 'left';
  }
  // the easy map pencil dot (off by default)
  if (easyMapDot) {
    ctx.fillStyle = 'rgba(40,40,40,0.75)'; ctx.beginPath(); ctx.arc(X(easyMapDot.x), Y(easyMapDot.z), R * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.font = `${fontPx}px VT323, monospace`; ctx.fillText('you (pencil)', X(easyMapDot.x) + R * 0.7, Y(easyMapDot.z) + R * 0.2);
  }
  // fold creases
  for (const [x0, y0, x1, y1] of [[size / 3, 0, size / 3, H], [(2 * size) / 3, 0, (2 * size) / 3, H], [0, H / 2, size, H / 2]]) {
    ctx.strokeStyle = 'rgba(90,70,40,0.16)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0 + 2, y0); ctx.lineTo(x1 + 2, y1); ctx.stroke();
  }
  // title cartouche
  ctx.fillStyle = 'rgba(239,227,198,0.95)'; ctx.fillRect(24, 30, size * 0.46, size / 18);
  ctx.strokeStyle = '#1e1a16'; ctx.lineWidth = 2; ctx.strokeRect(24, 30, size * 0.46, size / 18);
  ctx.fillStyle = '#1e1a16'; ctx.font = `${Math.round(size / 40)}px VT323, monospace`; ctx.textAlign = 'left';
  ctx.fillText(TITLE, 36, 30 + size / 36);
  // index panel
  const px = size + 16;
  ctx.fillStyle = '#e6d8b8'; ctx.fillRect(size, 0, panelW, H);
  ctx.strokeStyle = '#1e1a16'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(size, 0); ctx.lineTo(size, H); ctx.stroke();
  ctx.fillStyle = '#1e1a16'; ctx.font = `${Math.round(size / 42)}px VT323, monospace`;
  ctx.fillText('STREET INDEX', px, 40);
  const idx = streetIndex(map);
  const rowH = Math.min(26, (H - 130) / Math.ceil(idx.length / 2));
  ctx.font = `${Math.max(12, Math.round(rowH * 0.85))}px VT323, monospace`;
  const colW = (panelW - 48) / 2, gap = 16;
  idx.forEach((s, i) => {
    const col = i < Math.ceil(idx.length / 2) ? 0 : 1, row = col ? i - Math.ceil(idx.length / 2) : i;
    const y = 76 + row * rowH;
    const refs = s.refs.length > 3 ? `${s.refs[0]}-${s.refs[s.refs.length - 1]}` : s.refs.join(' ');
    const x0 = px + col * (colW + gap);
    ctx.textAlign = 'left'; ctx.fillText(fit(ctx, s.name, colW - 70), x0, y);
    ctx.textAlign = 'right'; ctx.fillText(refs, x0 + colW, y);
  });
  // the credit, always in the corner
  ctx.textAlign = 'left'; ctx.font = `${Math.round(size / 70)}px VT323, monospace`; ctx.fillStyle = '#1e1a16';
  ctx.fillText(CREDIT, px, H - 22);
  return { scale, labels: placed };
}

function fit(ctx, s, maxW) {
  if (!ctx.measureText || ctx.measureText(s).width <= maxW) return s;
  let t = s; while (t.length > 4 && ctx.measureText(`${t}.`).width > maxW) t = t.slice(0, -1);
  return `${t}.`;
}

export { gridRef };
