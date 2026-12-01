// The shop from the inside: checkerboard floor, brick and cream walls, a door, a counter that runs wall to wall, a register,
// the order board, and Kyle behind it all. Built in local coordinates (see sim/shop.js) and placed far from the town.
import * as THREE from '../three.js';
import { retroMaterial } from './retro.js';
import { makeCanvasTexture, label } from './textures.js';
import { makeTeen } from './people.js';
import { createRng } from '../core/rng.js';
import { SHOP, ORIGIN } from '../sim/shop.js';
import { GAME_NAME } from '../config.js';

const mats = new Map();
const mat = (c, extra = {}) => { const k = `${c}|${JSON.stringify(extra)}`; if (!mats.has(k)) mats.set(k, retroMaterial({ color: c, ...extra })); return mats.get(k); };

function liveTexture(w, h, draw) {
  let ctx = null;
  const tex = makeCanvasTexture(w, h, (c) => { ctx = c; draw(c, w, h); });
  return { tex, redraw(fn) { if (!ctx) return; fn(ctx, w, h); tex.needsUpdate = true; } };
}

const checker = () => makeCanvasTexture(8, 8, (ctx) => {
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { ctx.fillStyle = (x + y) % 2 ? '#e8dcc0' : '#8a2b23'; ctx.fillRect(x * 4, y * 4, 4, 4); }
}, { repeat: true });

/** Up to four lines for the order board, plus a header. Pure so a test can read it. */
export function boardLines(waiting) {
  const w = Array.isArray(waiting) ? waiting : [];
  const lines = w.slice(0, 4).map((t) => `${t.address.number} ${t.address.street}`.slice(0, 22));
  if (w.length > 4) lines.push(`+${w.length - 4} more`);
  return { header: w.length ? `ORDERS UP: ${w.length}` : 'NO ORDERS', lines };
}

function drawBoard(ctx, w, h, { header, lines }) {
  ctx.fillStyle = '#1d2a22'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = '#f3e9d2'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.font = '26px VT323, monospace'; ctx.fillText(header, 14, 10);
  ctx.fillStyle = '#d8c8a0'; ctx.font = '22px VT323, monospace';
  lines.forEach((l, i) => ctx.fillText(l, 14, 44 + i * 24));
}
function drawRegister(ctx, w, h, text) {
  ctx.fillStyle = '#0d1a10'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#7dff8a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${h - 4}px VT323, monospace`;
  ctx.fillText(text, w / 2, h / 2 + 1);
}
function drawMenu(ctx, w, h) {
  ctx.fillStyle = '#f3e9d2'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#c8312a'; ctx.fillRect(0, 0, w, 28);
  ctx.fillStyle = '#f3e9d2'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '22px VT323, monospace'; ctx.fillText('MENU', w / 2, 15);
  ctx.fillStyle = '#14110f'; ctx.textAlign = 'left'; ctx.font = '17px VT323, monospace';
  ['Plain pie ...... 6.50', 'Sausage pie ... 8.25', 'Grinders ...... 3.75', 'Garlic knots .. 1.50', 'Soda .......... 0.75'].forEach((l, i) => ctx.fillText(l, 12, 44 + i * 19));
}

export function createShop() {
  const group = new THREE.Group();
  group.name = 'shop-interior';
  group.position.set(ORIGIN.x, 0, ORIGIN.z);
  const S = SHOP, W = S.x1 - S.x0, D = S.z1 - S.z0, H = S.height;
  const box = (w, h, d, material, x, y, z, name) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.set(x, y, z); if (name) m.name = name; group.add(m); return m; };
  const plane = (w, h, material, x, y, z, ry = 0, name) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.position.set(x, y, z); m.rotation.y = ry; if (name) m.name = name; group.add(m); return m; };

  // Floor and ceiling
  const ft = checker(); ft.repeat.set(W, D);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), retroMaterial({ map: ft, color: 0xffffff }, { snap: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (S.z0 + S.z1) / 2); floor.name = 'shop-floor'; group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W + 1, D + 1), mat(0xe8dcc0));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (S.z0 + S.z1) / 2); ceil.name = 'shop-ceiling'; group.add(ceil);

  // Walls: cream above, brick wainscot below, outside faces plain
  const cream = mat(0xe3d6b6), brick = mat(0x9c4a36), trim = mat(0x4a3322);
  const T = 0.25, wallZ = (S.z0 + S.z1) / 2;
  box(W + 2 * T, H, T, cream, 0, H / 2, S.z0 - T / 2, 'wall-n');
  box(T, H, D + 2 * T, cream, S.x0 - T / 2, H / 2, wallZ, 'wall-w');
  box(T, H, D + 2 * T, cream, S.x1 + T / 2, H / 2, wallZ, 'wall-e');
  const dh = S.door.halfW, gapL = S.door.x - dh, gapR = S.door.x + dh;
  box(gapL - S.x0 + T, H, T, cream, (S.x0 - T + gapL) / 2, H / 2, S.z1 + T / 2, 'wall-sw');
  box(S.x1 + T - gapR, H, T, cream, (gapR + S.x1 + T) / 2, H / 2, S.z1 + T / 2, 'wall-se');
  box(2 * dh, H - 2.15, T, cream, S.door.x, 2.15 + (H - 2.15) / 2, S.z1 + T / 2, 'door-lintel');
  box(W, 1.0, 0.04, brick, 0, 0.5, S.z0 + 0.02, 'wainscot-n'); box(0.04, 1.0, D, brick, S.x0 + 0.02, 0.5, wallZ, 'wainscot-w'); box(0.04, 1.0, D, brick, S.x1 - 0.02, 0.5, wallZ, 'wainscot-e');
  box(gapL - S.x0, 1.0, 0.04, brick, (S.x0 + gapL) / 2, 0.5, S.z1 - 0.02, 'wainscot-sw'); box(S.x1 - gapR, 1.0, 0.04, brick, (gapR + S.x1) / 2, 0.5, S.z1 - 0.02, 'wainscot-se');
  // Door frame and the evening outside, seen through the doorway
  box(0.08, 2.15, 0.12, trim, gapL, 1.075, S.z1, 'door-frame-l'); box(0.08, 2.15, 0.12, trim, gapR, 1.075, S.z1, 'door-frame-r');
  plane(2 * dh, 2.15, new THREE.MeshBasicMaterial({ color: 0xd9b27a }), S.door.x, 1.075, S.z1 + 0.6, Math.PI, 'doorway-outside');
  plane(0.9, 0.22, new THREE.MeshBasicMaterial({ map: label('EXIT', { fg: '#f3e9d2', bg: '#8a2b23', w: 64, h: 16 }) }), S.door.x, 2.4, S.z1 - 0.01, Math.PI, 'exit-sign');
  // Windows, lit pale blue
  const glass = new THREE.MeshBasicMaterial({ color: 0x8fa6c0 });
  for (const z of [-1, 2.2]) { plane(1.5, 1.1, glass, S.x0 + 0.02, 1.7, z, Math.PI / 2, 'window-w'); box(0.05, 1.18, 1.58, trim, S.x0 + 0.01, 1.7, z, 'window-frame-w'); }
  plane(1.8, 1.1, glass, -3, 1.7, S.z1 - 0.02, Math.PI, 'window-s'); box(1.88, 1.18, 0.05, trim, -3, 1.7, S.z1 - 0.01, 'window-frame-s');

  // The counter, wall to wall, with a laminate top
  const C = S.counter, cz = (C.z0 + C.z1) / 2, cd = C.z1 - C.z0;
  box(C.x1 - C.x0, C.height - 0.05, cd, mat(0x8a2b23), 0, (C.height - 0.05) / 2, cz, 'counter');
  box(C.x1 - C.x0, 0.06, cd + 0.12, mat(0xe8dcc0), 0, C.height, cz, 'counter-top');
  box(C.x1 - C.x0, 0.12, 0.04, mat(0x2b2b30), 0, 0.06, C.z1 + 0.01, 'counter-kick');
  // Register, with a screen that shows the ticket count
  const R = S.register;
  box(0.5, 0.26, 0.4, mat(0xcfc4a8), R.x, C.height + 0.16, R.z, 'register');
  const regScreen = liveTexture(64, 20, (ctx, w, h) => drawRegister(ctx, w, h, 'NO ORDERS'));
  const rs = plane(0.3, 0.1, new THREE.MeshBasicMaterial({ map: regScreen.tex }), R.x, C.height + 0.36, R.z + 0.1, 0, 'register-screen');
  rs.rotation.x = -0.5;
  // The spike: one paper slip per waiting ticket, up to four
  const spikeX = -1.9;
  box(0.02, 0.28, 0.02, mat(0x2b2b30), spikeX, C.height + 0.17, cz, 'spike');
  const slips = [0, 1, 2, 3].map((i) => box(0.16, 0.012, 0.1, mat(0xf3e9d2), spikeX, C.height + 0.05 + i * 0.03, cz, `slip-${i}`));
  slips.forEach((s, i) => { s.rotation.y = i * 0.7; s.visible = false; });
  // A bell and a pizza box on the counter, for the 90s
  box(0.1, 0.05, 0.1, mat(0xc8c8c8), -0.9, C.height + 0.05, cz + 0.15, 'bell');
  box(0.5, 0.06, 0.5, mat(0xd8c8a0), 0.4, C.height + 0.06, cz + 0.05, 'pizza-box').rotation.y = 0.3;

  // The back wall: order board, menu board, the oven and a prep table
  const board = liveTexture(256, 112, (ctx, w, h) => drawBoard(ctx, w, h, boardLines([])));
  const orderBoard = plane(2.9, 1.27, new THREE.MeshBasicMaterial({ map: board.tex }), 2.5, 2.15, S.z0 + 0.03, 0, 'order-board');
  plane(3.0, 1.5, new THREE.MeshBasicMaterial({ map: makeCanvasTexture(256, 128, drawMenu) }), -2.7, 2.15, S.z0 + 0.03, 0, 'menu-board');
  box(2.2, 1.7, 0.9, mat(0x2b2b30), 3.4, 0.85, S.z0 + 0.5, 'oven');
  plane(1.5, 0.6, new THREE.MeshBasicMaterial({ color: 0xff8a3a }), 3.4, 0.9, S.z0 + 0.96, 0, 'oven-glow');
  box(2.0, 0.9, 0.7, mat(0xa8a8a8), -3.6, 0.45, S.z0 + 0.4, 'prep-table');

  // The customer side: a bench along the east wall and a table with a pizza box
  const B = S.bench, T2 = S.table;
  box(B.x1 - B.x0, 0.45, B.z1 - B.z0, mat(0x8a2b23), (B.x0 + B.x1) / 2, 0.225, (B.z0 + B.z1) / 2, 'bench');
  box(0.1, 0.5, B.z1 - B.z0, mat(0x8a2b23), B.x1 - 0.05, 0.7, (B.z0 + B.z1) / 2, 'bench-back');
  box(T2.x1 - T2.x0, 0.06, T2.z1 - T2.z0, mat(0xe8dcc0), (T2.x0 + T2.x1) / 2, 0.74, (T2.z0 + T2.z1) / 2, 'table-top');
  box(0.1, 0.72, 0.1, mat(0x4a3322), (T2.x0 + T2.x1) / 2, 0.36, (T2.z0 + T2.z1) / 2, 'table-leg');
  box(0.4, 0.05, 0.4, mat(0xd8c8a0), (T2.x0 + T2.x1) / 2, 0.8, (T2.z0 + T2.z1) / 2, 'table-box');
  // The shop's sign, high on the back wall
  plane(2.0, 0.34, new THREE.MeshBasicMaterial({ map: label(GAME_NAME, { fg: '#c8312a', bg: '#f3e9d2', w: 256, h: 44 }) }), 0, 2.88, S.z0 + 0.04, 0, 'shop-name');

  // Kyle, behind the counter, facing the customer
  const kyle = makeTeen(createRng(11), { role: 'coworker' });
  kyle.position.set(S.kyle.x, 0, S.kyle.z);
  kyle.rotation.y = S.kyle.yaw;
  kyle.name = 'kyle';
  group.add(kyle);

  // Its own light, so the room is bright whatever the hour is in town
  group.add(new THREE.HemisphereLight(0xfff2dc, 0x8a6a50, 1.0));
  const lamp1 = new THREE.PointLight(0xffe0b0, 12, 20, 1.2); lamp1.position.set(0, 2.8, 0.8); group.add(lamp1);
  const lamp2 = new THREE.PointLight(0xffd8a0, 7, 14, 1.2); lamp2.position.set(0, 2.7, -3); group.add(lamp2);

  let lastKey = '';
  return {
    group, kyle, orderBoard,
    /** Redraw the order board, the register and the slips when the waiting tickets change. */
    setOrders(waiting) {
      const w = Array.isArray(waiting) ? waiting : [];
      const key = w.map((t) => t.id).join('|');
      if (key === lastKey) return;
      lastKey = key;
      const bl = boardLines(w);
      board.redraw((c, cw, ch) => drawBoard(c, cw, ch, bl));
      regScreen.redraw((c, cw, ch) => drawRegister(c, cw, ch, w.length ? `ORDERS ${w.length}` : 'NO ORDERS'));
      slips.forEach((s, i) => { s.visible = i < w.length; });
    },
    update(t) { if (kyle.userData.idle) kyle.userData.idle(t); },
  };
}
