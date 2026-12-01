// Keyboard and gamepad to car input. Keys are stored by KeyboardEvent.code so any layout works.

export const ACTIONS = ['gas', 'brake', 'left', 'right', 'lookLeft', 'lookRight', 'interact', 'map', 'tape', 'next', 'lights', 'horn', 'cruise', 'reset', 'pause'];
export const ACTION_LABELS = {
  gas: 'Gas', brake: 'Brake, then reverse', left: 'Steer left', right: 'Steer right', lookLeft: 'Look left', lookRight: 'Look right',
  interact: 'Interact', map: 'Map', tape: 'Tape play or stop', next: 'Next song', lights: 'Headlights', horn: 'Horn',
  cruise: 'Cruise control', reset: 'Back on the road', pause: 'Pause',
};
export const DEFAULT_KEYS = Object.freeze({
  gas: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  lookLeft: ['KeyQ'],
  lookRight: ['KeyE'],
  interact: ['KeyF', 'Enter'],
  map: ['KeyM'],
  tape: ['KeyT'],
  next: ['KeyY'],
  lights: ['KeyL'],
  horn: ['KeyH'],
  cruise: ['KeyC'],
  reset: ['KeyR'],
  pause: ['Escape', 'KeyP'],
});
// The W3C Gamepad spec's standard mapping: buttons by index.
export const PAD = { a: 0, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, ls: 10, rs: 11 };
const PAD_ACTIONS = { interact: PAD.a, map: PAD.y, tape: PAD.x, next: PAD.rb, lights: PAD.lb, horn: PAD.ls, cruise: PAD.rs, reset: PAD.back, pause: PAD.start };
export const DEAD = 0.15;

export const resetKeys = () => Object.fromEntries(ACTIONS.map((a) => [a, [...DEFAULT_KEYS[a]]]));

/** Bind code as the first key of action. Refuses a code another action already uses. */
export function remap(keys, action, code) {
  if (!ACTIONS.includes(action) || typeof code !== 'string' || !code) return { keys, conflict: null };
  for (const a of ACTIONS) if (a !== action && (keys[a] || []).includes(code)) return { keys, conflict: a };
  const cur = (keys[action] || []).filter((c) => c !== code);
  const next = { ...keys, [action]: [code, ...cur].slice(0, 2) };
  return { keys: next, conflict: null };
}

/** Keys valid for every action and no code used twice, else defaults. */
export function sanitizeKeys(k) {
  if (!k || typeof k !== 'object') return resetKeys();
  const out = {}; const used = new Set();
  for (const a of ACTIONS) {
    const list = Array.isArray(k[a]) ? k[a].filter((c) => typeof c === 'string' && /^[A-Za-z0-9]{1,24}$/.test(c)).slice(0, 2) : [];
    if (!list.length || list.some((c) => used.has(c))) return resetKeys();
    list.forEach((c) => used.add(c));
    out[a] = list;
  }
  return out;
}

const dz = (v) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));
const btn = (pad, i) => { const b = pad && pad.buttons && pad.buttons[i]; return b ? (typeof b === 'object' ? Number(b.value) || (b.pressed ? 1 : 0) : Number(b) || 0) : 0; };

/**
 * @param {Set<string>} pressed codes held now
 * @param {object} keys KeyMap
 * @param {{axes:number[], buttons:any[]}|null} pad
 * @param {Set<string>} [prev] actions held last frame, to compute edges
 * @returns {{throttle:number, brake:number, steer:number, cruiseToggle:boolean, lookX:number, strafe:number, walkY:number, rightX:number, held:Set<string>, edges:string[]}}
 * On foot the same input walks: throttle and brake walk, steer and rightX turn, strafe (the look keys) sidesteps, walkY is the left stick's up and down.
 */
export function inputFrom(pressed, keys, pad = null, prev = new Set()) {
  const held = new Set();
  for (const a of ACTIONS) if ((keys[a] || []).some((c) => pressed.has(c))) held.add(a);
  let throttle = held.has('gas') ? 1 : 0;
  let brake = held.has('brake') ? 1 : 0;
  let steer = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
  let lookX = (held.has('lookRight') ? 1 : 0) - (held.has('lookLeft') ? 1 : 0);
  const strafe = lookX; // on foot the look keys sidestep; the right stick turns instead
  let walkY = 0, rightX = 0;
  if (pad) {
    const ax = pad.axes || [];
    const rt = btn(pad, PAD.rt), lt = btn(pad, PAD.lt);
    if (rt > throttle) throttle = rt < 0.05 ? 0 : rt;
    if (lt > brake) brake = lt < 0.05 ? 0 : lt;
    const sx = dz(Number(ax[0]) || 0);
    if (sx !== 0) steer = sx;
    const lx = dz(Number(ax[2]) || 0);
    if (lx !== 0) lookX = lx;
    walkY = -dz(Number(ax[1]) || 0); // stick up is negative: up walks forward
    rightX = lx;
    for (const [a, i] of Object.entries(PAD_ACTIONS)) if (btn(pad, i) > 0.5) held.add(a);
  }
  const edges = [...held].filter((a) => !prev.has(a));
  return { throttle, brake, steer: Math.max(-1, Math.min(1, steer)), cruiseToggle: edges.includes('cruise'), lookX, strafe, walkY, rightX, held, edges };
}

/** The name of a key code for a prompt: KeyF is F, Enter is Enter. */
export const keyLabel = (code) => String(code || '').replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, '');
