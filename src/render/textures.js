// Every texture is drawn at runtime on a canvas, nearest-filtered, deterministic by seed. No image files.
import * as THREE from '../three.js';
import { createRng } from '../core/rng.js';

const hasCanvas = () => typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';
function canvas(w, h) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}

/** A canvas texture, or a blank placeholder where there is no canvas (node tests). */
export function makeCanvasTexture(w, h, draw, { repeat = false } = {}) {
  if (!hasCanvas()) { const t = new THREE.Texture(); t.userData.placeholder = true; return t; }
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  return t;
}

function speckle(ctx, w, h, rng, base, spread, n) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = Math.floor((rng.next() - 0.5) * spread);
    ctx.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 255})`;
    ctx.fillRect(Math.floor(rng.next() * w), Math.floor(rng.next() * h), 1, 1);
  }
}

export const asphalt = (seed = 1) => makeCanvasTexture(64, 64, (ctx, w, h) => {
  const rng = createRng(seed);
  speckle(ctx, w, h, rng, '#3b3a3c', 90, 900);
  ctx.strokeStyle = 'rgba(20,20,22,0.7)';
  for (let i = 0; i < 3; i++) { ctx.beginPath(); let x = rng.next() * w, y = rng.next() * h; ctx.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rng.next() - 0.5) * 14; y += (rng.next() - 0.5) * 14; ctx.lineTo(x, y); } ctx.stroke(); }
}, { repeat: true });

export const grass = (seed = 2) => makeCanvasTexture(64, 64, (ctx, w, h) => {
  const rng = createRng(seed);
  speckle(ctx, w, h, rng, '#4d5a2c', 80, 1400);
  const leaves = ['#a8481f', '#c9772a', '#8a2f1c', '#d1a03a'];
  for (let i = 0; i < 70; i++) { ctx.fillStyle = leaves[Math.floor(rng.next() * leaves.length)]; ctx.fillRect(Math.floor(rng.next() * w), Math.floor(rng.next() * h), 1 + Math.floor(rng.next() * 2), 1); }
}, { repeat: true });

export const bark = (seed = 3) => makeCanvasTexture(16, 32, (ctx, w, h) => {
  const rng = createRng(seed);
  speckle(ctx, w, h, rng, '#4a3727', 70, 200);
  ctx.fillStyle = 'rgba(20,12,8,0.6)';
  for (let x = 0; x < w; x += 3 + Math.floor(rng.next() * 3)) ctx.fillRect(x, 0, 1, h);
}, { repeat: true });

export const siding = (seed = 4, color = '#b9ad94') => makeCanvasTexture(32, 32, (ctx, w, h) => {
  const rng = createRng(seed);
  speckle(ctx, w, h, rng, color, 40, 200);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 3; y < h; y += 4) ctx.fillRect(0, y, w, 1);
}, { repeat: true });

/** A sign or mailbox label: text drawn on a plate. Untrusted text is only ever drawn with fillText. */
export function label(text, { fg = '#f3e9d2', bg = '#1f5a32', w = 128, h = 32, border = true } = {}) {
  return makeCanvasTexture(w, h, (ctx) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    if (border) { ctx.strokeStyle = fg; ctx.lineWidth = 2; ctx.strokeRect(2, 2, w - 4, h - 4); }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = Math.floor(h * 0.72);
    ctx.font = `${size}px VT323, monospace`;
    const s = String(text);
    while (size > 8 && ctx.measureText(s).width > w - 8) { size -= 1; ctx.font = `${size}px VT323, monospace`; }
    ctx.fillText(s, w / 2, h / 2 + 1);
  });
}
