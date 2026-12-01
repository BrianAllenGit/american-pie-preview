// Pure screen maths for phones: where the 3D view sits, how big its render target is, which field of view it gets.
// Everything here is plain numbers in and out so it is tested without a browser.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const R = Math.round;
const rect = (x, y, w, h) => ({ x: R(x), y: R(y), w: R(w), h: R(h) });

/**
 * The handheld shell on a touch screen: where the plastic body, the screen bezel, the screen itself and the control deck sit.
 * Portrait is a tall console: shoulder buttons on the top edge, the bezel, then a deck with the D-pad on the left and A and B on the right.
 * Landscape is a wide one: the D-pad column on the left, the bezel in the middle, the A and B column on the right.
 * `insets` are the safe-area insets (a notch, rounded corners, the home bar). `u` scales the controls (1 is the design size).
 */
export function handheldLayout(w, h, insets = {}) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  const sl = Math.max(0, insets.left || 0), sr = Math.max(0, insets.right || 0), st = Math.max(0, insets.top || 0), sb = Math.max(0, insets.bottom || 0);
  const G = 8; // the gap between the console and the glass edge of the phone
  const bx = G + sl, by = G + st, bw = Math.max(200, W - 2 * G - sl - sr), bh = Math.max(200, H - 2 * G - st - sb);
  const portrait = H > W;
  const PADX = 14, PADTOP = portrait ? 26 : 16, PADBOT = portrait ? 32 : 30;
  if (portrait) {
    const ears = 56, zx = bx + 10, zw = bw - 20, sw = zw - 2 * PADX;
    const deckIdeal = 360;
    const avail = bh - ears - PADTOP - PADBOT - 14 - deckIdeal;
    const sh = clamp(avail, sw * 0.6, sw * 1.25);
    const zy = by + ears, zh = PADTOP + sh + PADBOT;
    const dy = zy + zh + 10, dh = by + bh - dy;
    return {
      portrait, handheld: true, viewW: R(sw), viewH: R(sh), ctlH: 0,
      u: clamp(Math.min(dh / 360, bw / 374), 0.78, 1.2),
      body: rect(bx, by, bw, bh), bezel: rect(zx, zy, zw, zh), screen: rect(zx + PADX, zy + PADTOP, sw, sh), deck: rect(bx, dy, bw, dh),
    };
  }
  const col = Math.max(60, Math.min(clamp(bw * 0.2, 150, 190), (bw - 220) / 2));
  const zw = bw - 2 * col, sh0 = bh - 16 - PADTOP - PADBOT + 16 - 8;
  const sw0 = zw - 2 * PADX;
  const sw = Math.min(sw0, sh0 * 1.55), sh = Math.min(sh0, sw / 1.25);
  const zh = PADTOP + sh + PADBOT, zx = bx + (bw - zw) / 2 + (zw - (sw + 2 * PADX)) / 2, zy = by + 8 + (bh - 16 - zh) / 2;
  return {
    portrait, handheld: true, viewW: R(sw), viewH: R(sh), ctlH: 0,
    u: clamp(bh / 374, 0.8, 1.15),
    body: rect(bx, by, bw, bh), bezel: rect(zx, zy, sw + 2 * PADX, zh), screen: rect(zx + PADX, zy + PADTOP, sw, sh), deck: rect(bx, by, bw, bh), col: R(col),
  };
}

/** Desktop: the view fills the window. A touch screen gets the handheld shell, and the 3D view is the shell's screen. */
export function layoutFor(w, h, touch, insets = {}) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  if (!touch) return { portrait: H > W, handheld: false, viewW: W, viewH: H, ctlH: 0 };
  return handheldLayout(W, H, insets);
}

/** The low-res world target: a fixed height (270 on desktop) and whatever width keeps the screen's shape, so nothing is stretched. */
export function targetSize(viewW, viewH, baseH = 270) {
  const aspect = viewW / Math.max(1, viewH);
  return { w: Math.max(64, Math.round(baseH * aspect)), h: baseH, aspect };
}

/**
 * Vertical field of view in degrees for a horizontal setting (60 to 90) and the real aspect ratio.
 * A tall, narrow view gets its horizontal angle capped so it does not become a fish-eye.
 */
export function vfovFor(hDeg, aspect) {
  const a = Math.max(0.2, aspect);
  const h = a < 1.2 ? Math.min(hDeg, 64) : hDeg;
  return (2 * Math.atan(Math.tan((h * Math.PI) / 360) / a) * 180) / Math.PI;
}

/** What quality an `auto` setting means here. */
export const resolveQuality = (setting, touch) => (setting === 'full' || setting === 'phone' || setting === 'modern' ? setting : touch ? 'phone' : 'full');

/** Numbers each quality uses. Phone: a smaller world target, a nearer far plane (the sky dome shrinks to match), denser fog. */
export const QUALITY = Object.freeze({
  full: { baseH: 270, far: 3500, skyScale: 1, fogScale: 1, shadows: false, look: 'classic' },
  phone: { baseH: 216, far: 1400, skyScale: 0.4, fogScale: 1.7, shadows: false, look: 'classic' },
  // Modern retro: twice the render height, soft sun shadows, 4 bits per channel with a light dither. Same palette, same chunky geometry.
  modern: { baseH: 540, far: 3500, skyScale: 1, fogScale: 1, shadows: true, look: 'modern' },
  // The same look on a phone: 1.5 times the phone height, no shadow pass (the one expensive part), the phone's near fog and far plane.
  modernPhone: { baseH: 324, far: 1400, skyScale: 0.4, fogScale: 1.7, shadows: false, look: 'modern' },
});

/** The numbers for a Picture setting on this device. Modern retro on a touch screen is the lighter variant. */
export const presetFor = (setting, touch) => {
  const k = resolveQuality(setting, touch);
  return QUALITY[k === 'modern' && touch ? 'modernPhone' : k];
};
