// Touch input: pure helpers (tested in Node) and the on-screen controls (built with createElement only).
// The controls only feed the same input the keyboard and gamepad feed. Nothing about the rules changes.

export const STICK_R = 54;      // px of drag for full deflection
export const STICK_DEAD = 0.14;
export const DPAD_R = 44;       // px from the centre of the D-pad for full deflection
export const DPAD_DEAD = 0.16;
export const LOOK_RAD_PER_PX = 0.0075;

/** Is this a touch device? A coarse primary pointer, or a touch screen on a device that cannot hover (a laptop with a mouse is not one). */
export function detectTouch({ coarse = false, hover = true, maxTouchPoints = 0 } = {}) {
  return !!coarse || (Number(maxTouchPoints) > 0 && !hover);
}

/** A drag from where the thumb landed, as a stick: x right, y up, both -1 to 1, with a dead zone. */
export function stickAxis(dx, dy, r = STICK_R, dead = STICK_DEAD) {
  const f = (v) => { const n = Math.max(-1, Math.min(1, v / r)); return Math.abs(n) < dead ? 0 : (n - Math.sign(n) * dead) / (1 - dead); };
  return { x: f(dx), y: f(-dy) };
}

export const USE_LABELS = { rescue: 'CALL SHOP', getOut: 'GET OUT', gas: 'PUMP GAS', getIn: 'GET IN', knock: 'KNOCK', counter: 'TALK' };
/** Text of the Use button for what Interact would do now. Null means nothing to do: the button says USE and is dimmed. */
export const useLabel = (action) => USE_LABELS[action] || 'USE';

/** The held state the loop reads each frame, from the raw touch state. Driving: x steers, gas and brake are buttons. On foot: the stick walks and sidesteps. */
export function touchInput(state, onFoot) {
  const s = state.stick || { x: 0, y: 0 };
  if (onFoot) return { steer: 0, throttle: 0, brake: 0, walkY: s.y, strafe: s.x };
  return { steer: s.x, throttle: state.gas ? 1 : 0, brake: state.brake ? 1 : 0, walkY: 0, strafe: 0 };
}

/** Which arm of the D-pad a press at (dx, dy) from its centre is on, for menu navigation. Null inside the centre dead spot. */
export function dpadDir(dx, dy, dead = 14) {
  if (Math.hypot(dx, dy) < dead) return null;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
}

/** What the A and B faces say in each mode. In the car A is gas and B is brake; on foot A is the use button; in a menu they are OK and BACK. */
export const FACE_LABELS = Object.freeze({ car: { a: 'GAS', b: 'BRAKE' }, foot: { a: 'USE', b: '' }, off: { a: 'OK', b: 'BACK' } });

function el(tag, cls, attrs = {}, text) {
  const e = document.createElement(tag);
  e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * The handheld console: plastic body, screen bezel, glass, and the controls on it. Everything is built with createElement only.
 * The 3D view is the console's screen (#screen), which main.js sizes. The controls only feed the same input the keyboard and gamepad feed.
 *   D-pad (.tz-stick): steer while driving, walk on foot, move the focus in a menu.   A / B: GAS and BRAKE, USE on foot, OK and BACK in a menu.
 *   SELECT: map.   START: pause.   L: horn (hold).   R: the tray of tape, song, lights, cruise and Back on the road.
 * On foot, dragging the screen turns your head (.tz-look).
 */
export function createTouchControls(root, { brand = 'AMERICAN PIE' } = {}) {
  const state = { stick: { x: 0, y: 0 }, gas: false, brake: false, horn: false, look: 0 };
  const edges = [];
  let mode = 'off';      // 'car' | 'foot' | 'off' (off means a menu or the map is up: the pad moves the focus)
  let enabled = false;

  // ----- the plastic: body, bezel, wordmark, power light, wells, grille (decoration only) -----
  const decor = el('div', 'hh', { 'aria-hidden': 'true' });
  const bezel = el('div', 'hh-bezel');
  bezel.append(el('span', 'hh-led'), el('span', 'hh-led-label', {}, 'POWER'));
  const mark = el('div', 'hh-brand');
  mark.append(el('i', 'hh-pie'), el('b', 'hh-name', {}, brand), el('span', 'hh-rule hh-rule-a'), el('span', 'hh-rule hh-rule-b'));
  bezel.append(mark);
  const deckDecor = el('div', 'hh-deck');
  const grille = el('div', 'hh-grille'); for (let i = 0; i < 6; i++) grille.append(el('span', 'hh-slot'));
  deckDecor.append(el('div', 'hh-dish'), el('div', 'hh-well'), el('span', 'hh-silk hh-silk-a', {}, 'A'), el('span', 'hh-silk hh-silk-b', {}, 'B'), grille,
    el('span', 'hh-silk hh-silk-sel', {}, 'SELECT'), el('span', 'hh-silk hh-silk-sta', {}, 'START'), el('span', 'hh-silk hh-silk-l', {}, 'HORN'), el('span', 'hh-silk hh-silk-r', {}, 'MORE'));
  decor.append(el('div', 'hh-body'), bezel, deckDecor);
  const glass = el('div', 'hh-glass', { 'aria-hidden': 'true' });
  glass.append(el('span', 'hh-sheen'));

  // ----- the controls -----
  const wrap = el('div', 'touchui');
  wrap.setAttribute('aria-label', 'Console controls');
  const deck = el('div', 'hh-deck hh-controls');
  const stickZone = el('div', 'tz tz-stick', { role: 'group', 'aria-label': 'D-pad: steer, walk, or move through menus' });
  const dpad = el('div', 'dpad');
  for (const d of ['up', 'down', 'left', 'right']) dpad.append(el('span', `dpad-arm dpad-${d}`));
  dpad.append(el('span', 'dpad-hub'));
  stickZone.append(dpad);
  const lookZone = el('div', 'tz tz-look');
  lookZone.append(el('span', 'look-hint', {}, 'DRAG HERE TO LOOK'));

  const btn = (cls, label, aria) => { const b = el('button', `tb ${cls}`, { type: 'button', 'aria-label': aria || label }, label); b.addEventListener('contextmenu', (e) => e.preventDefault()); return b; };
  const tap = (b, action) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (typeof action === 'function') action(); else edges.push(action); b.classList.add('down'); setTimeout(() => b.classList.remove('down'), 140); });
  const hold = (b, key) => {
    const set = (v) => { state[key] = v; b.classList.toggle('down', v); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* not capturable */ } set(true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false));
  };
  const gas = btn('tb-gas tb-face', 'GAS', 'Gas (A)'); hold(gas, 'gas');
  const brake = btn('tb-brake tb-face', 'BRAKE', 'Brake (B)'); hold(brake, 'brake');
  const use = btn('tb-use', 'USE', 'Use: get in or out, talk, knock'); tap(use, 'interact');
  const ok = btn('tb-ok tb-face', 'OK', 'OK, press the focused button (A)'); tap(ok, () => { const a = document.activeElement; if (a && a.closest && a.closest('.panel') && typeof a.click === 'function') a.click(); else menuNav('first'); });
  const back = btn('tb-back tb-face', 'BACK', 'Back (B)'); tap(back, () => menuNav('back'));
  const map = btn('tb-map tb-pill', '', 'SELECT: open the map'); tap(map, 'map');
  const pause = btn('tb-pause tb-pill', '', 'START: pause'); tap(pause, 'pause');
  const horn = btn('tb-horn tb-shoulder', 'HORN', 'Horn (L)'); hold(horn, 'horn');
  const more = btn('tb-more tb-shoulder', 'MORE', 'More controls (R)'); more.setAttribute('aria-expanded', 'false');
  const tray = el('div', 'tray');
  tray.hidden = true;
  const toggleTray = (v) => { tray.hidden = v === undefined ? !tray.hidden : !v; more.setAttribute('aria-expanded', String(!tray.hidden)); more.classList.toggle('down', !tray.hidden); };
  more.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleTray(); });
  const tapeB = btn('tb-small', 'TAPE', 'Tape play or stop'); tap(tapeB, 'tape');
  const nextB = btn('tb-small', 'SONG', 'Next song'); tap(nextB, 'next');
  const lightB = btn('tb-small', 'LIGHTS', 'Headlights'); tap(lightB, 'lights');
  const cruiseB = btn('tb-small', 'CRUISE', 'Cruise control'); tap(cruiseB, 'cruise');
  const resetB = btn('tb-small', 'ROAD', 'Back on the road'); tap(resetB, 'reset');
  tray.append(tapeB, nextB, lightB, cruiseB, resetB);
  const legend = el('p', 'hh-legend', {}, 'D-PAD MOVE   A OK   B BACK');
  deck.append(legend, stickZone, gas, brake, use, ok, back, map, pause);
  wrap.append(lookZone, deck, horn, more, tray);
  decor.hidden = glass.hidden = wrap.hidden = true;
  root.append(decor, glass, wrap);

  // ----- menus: the pad moves the focus, A presses, B backs out -----
  function menuNav(dir) {
    const panel = document.querySelector('.panel:not([hidden])');
    if (!panel) return;
    const list = [...panel.querySelectorAll('button:not([disabled]), input')];
    let a = document.activeElement;
    if (!a || !panel.contains(a)) { if (list[0]) list[0].focus(); a = document.activeElement; if (dir === 'first' || dir === 'down' || dir === 'right') return; }
    const key = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', back: 'Escape' }[dir];
    if (!key) return;
    (document.activeElement || panel).dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
  }

  // ----- the D-pad: centre-relative, like a real one. Analog while steering or walking, four arms in a menu -----
  let stickId = null, repeat = null, repeatT = null;
  const centreOf = () => { const r = dpad.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  const lit = (a) => { for (const [d, on] of [['up', a.y > 0.3], ['down', a.y < -0.3], ['left', a.x < -0.3], ['right', a.x > 0.3]]) dpad.classList.toggle(`on-${d}`, on); };
  const stopRepeat = () => { if (repeat) clearInterval(repeat); if (repeatT) clearTimeout(repeatT); repeat = repeatT = null; };
  const padAt = (e) => {
    const c = centreOf(), dx = e.clientX - c.x, dy = e.clientY - c.y;
    if (mode === 'off') return;
    state.stick = stickAxis(dx, dy, DPAD_R, DPAD_DEAD);
    lit(state.stick);
  };
  stickZone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    e.preventDefault(); stickId = e.pointerId;
    try { stickZone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    if (mode === 'off') {
      const c = centreOf(), d = dpadDir(e.clientX - c.x, e.clientY - c.y);
      if (d) { menuNav(d); dpad.classList.add(`on-${d}`); stopRepeat(); repeatT = setTimeout(() => { repeat = setInterval(() => menuNav(d), 150); }, 380); }
    } else padAt(e);
  });
  stickZone.addEventListener('pointermove', (e) => { if (e.pointerId === stickId) { e.preventDefault(); padAt(e); } });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null; stopRepeat(); state.stick = { x: 0, y: 0 }; lit(state.stick); for (const d of ['up', 'down', 'left', 'right']) dpad.classList.remove(`on-${d}`);
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stickZone.addEventListener(t, endStick);

  // ----- look: a horizontal drag on the screen turns the head on foot, in radians, banked until the loop takes it -----
  let lookId = null, lx = 0;
  lookZone.addEventListener('pointerdown', (e) => { if (lookId !== null) return; e.preventDefault(); lookId = e.pointerId; lx = e.clientX; try { lookZone.setPointerCapture(e.pointerId); } catch { /* ignore */ } });
  lookZone.addEventListener('pointermove', (e) => { if (e.pointerId !== lookId) return; e.preventDefault(); state.look += (e.clientX - lx) * LOOK_RAD_PER_PX; lx = e.clientX; });
  const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) lookZone.addEventListener(t, endLook);

  const release = () => { state.gas = state.brake = state.horn = false; state.stick = { x: 0, y: 0 }; stickId = null; lookId = null; stopRepeat(); lit(state.stick); for (const d of ['up', 'down', 'left', 'right']) dpad.classList.remove(`on-${d}`); for (const b of [gas, brake, horn]) b.classList.remove('down'); };
  const apply = () => { const on = enabled; decor.hidden = glass.hidden = wrap.hidden = !on; wrap.dataset.mode = mode; document.body.dataset.pad = mode; };
  return {
    state,
    /** Show or hide the whole console (a desktop has none). */
    setEnabled(v) { v = !!v; if (v === enabled) return; enabled = v; apply(); },
    /** car, foot or off. Off is a menu or the map: the pad and A/B drive the menu. Lets go of every held control. */
    setMode(m) {
      if (m === mode) { if (wrap.dataset.mode !== m) apply(); return; }
      mode = m; release(); if (m !== 'car') toggleTray(false);
      apply();
    },
    setUse(label, enabledNow) { if (use.textContent !== label) use.textContent = label; use.classList.toggle('idle', !enabledNow); },
    setCrowded(v) { wrap.classList.toggle('crowded', !!v); },
    takeEdges() { return edges.splice(0); },
    takeLook() { const v = state.look; state.look = 0; return v; },
    get mode() { return mode; },
    wrap, decor, glass,
  };
}
