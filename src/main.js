// Boot, loop and wiring. Every rule lives in a tested module; this file only connects them.
import * as THREE from './three.js';
import { createRng } from './core/rng.js';
import { label as clockLabel, isDark, dayLabel, SHIFT_END, WAGE_CAP } from './core/clock.js';
import { createGraph, streetIndex } from './map/graph.js';
import { newCar, stepCar, CAR } from './sim/car.js';
import { resolve, deflectHeading, findResetPoint, overlaps } from './sim/collide.js';
import { FOOT, newFoot, walkInput, stepFoot, walkBob, stepped, exitSpot, carCircles, doorCheck, interactFor, promptFor, pickupModel, reachableStand, placeAfter, doorFacing } from './game/foot.js';
import { SHOP, ORIGIN, createShopColliders, atCounter, inDoorway } from './sim/shop.js';
import { lotSpawn } from './sim/lot.js';
import { createShop } from './render/shop.js';
import { createParkedCar } from './render/parkedcar.js';
import { FOOT_LINES } from './game/lines.js';
import { GAS_CENTS_PER_GAL, wageCents, formatCents } from './game/economy.js';
import { startShift, shiftSeed, shiftReducer, applyToSave, MAX_CARRIED } from './game/shift.js';
import { loadSave, persist, defaultSave } from './game/save.js';
import { inputFrom, remap, resetKeys, ACTION_LABELS, ACTIONS, keyLabel } from './input/controls.js';
import { createCaptions } from './ui/captions.js';
import { createSay } from './ui/say.js';
import { ticketShort } from './ui/view.js';
import { createMenus } from './ui/menus.js';
import { drawPaperMap, MAP_SIZE, SPAN } from './ui/papermap.js';
import { createRetro } from './render/retro.js';
import { buildWorld } from './render/world.js';
import { createBeacon } from './render/beacon.js';
import { beaconTarget, beaconCaption, footBeaconTarget } from './game/beacon.js';
import { createInterior } from './render/interior.js';
import { makeTeen } from './render/people.js';
import { createTape } from './audio/mixtape.js';
import { createSfx } from './audio/sfx.js';
import { CANONICAL, GAME_NAME, GAME_NAME_UPPER } from './config.js';
import { createTouchControls, detectTouch, touchInput, useLabel } from './input/touch.js';
import { layoutFor, targetSize, vfovFor, resolveQuality, presetFor } from './ui/layout.js';

const GAS_R = 15, STOP_V = 1;
const PAUSING = new Set(['pickup', 'door', 'gas', 'rescue', 'pause', 'settings', 'controls', 'howto', 'clockOut', 'confirmEnd']);
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

document.title = GAME_NAME;

// Touch: a coarse primary pointer, or (later) the first real finger on the screen. Desktop keeps its 16:9 stretched view and no controls.
const mq = (q) => { try { return window.matchMedia(q).matches; } catch { return false; } };
let touchOn = detectTouch({ coarse: mq('(pointer: coarse)'), hover: mq('(hover: hover)'), maxTouchPoints: navigator.maxTouchPoints });
const probe = document.querySelector('.inset-probe');
// Safe-area insets (a notch, rounded corners, the home bar), read from a hidden element that uses env().
function insets() {
  if (!probe) return {};
  const c = getComputedStyle(probe), n = (v) => parseFloat(v) || 0;
  return { top: n(c.paddingTop), right: n(c.paddingRight), bottom: n(c.paddingBottom), left: n(c.paddingLeft) };
}
let layout = layoutFor(window.innerWidth, window.innerHeight, touchOn, insets());

const $ = (id) => document.getElementById(id);
const screenEl = $('screen'), canvas = $('view'), uiRoot = $('ui'), capEl = $('captions'), announce = $('announce'), hudEl = $('hud');
const fadeEl = Object.assign(document.createElement('div'), { className: 'fade' });
fadeEl.setAttribute('aria-hidden', 'true');
screenEl.append(fadeEl);

// ---------- storage, never trusted to work ----------
let storageOk = true;
const storage = {
  getItem(k) { return window.localStorage.getItem(k); },
  setItem(k, v) { window.localStorage.setItem(k, v); },
};
let { save, status } = (() => { try { return loadSave(storage); } catch { return { save: defaultSave(), status: 'blocked' }; } })();
if (status === 'blocked') storageOk = false;
if (status === 'new' || status === 'blocked') {
  try { save.settings.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { /* old browser */ }
  if (touchOn) save.settings.lighter = true; // a phone starts on lighter effects; Settings can turn them back on
}
const saveNow = () => { const ok = persist(storage, save); if (!ok && storageOk) { storageOk = false; menus.banner('Savings will not be kept in this window.'); } return ok; };

// ---------- UI ----------
const captions = createCaptions();
// Captions are drawn for the eyes only. Screen readers get each message once, through the #announce live region.
// Two messages in the same frame would collapse into one for a screen reader, so they are spoken at least 250 ms apart.
const sayQ = createSay({ set: (t) => { announce.textContent = t; } });
const say = (t) => sayQ.say(t);
// A caption that captions.push drops as a repeat is not spoken either.
const cap = (text, speaker = null, ms = 3200) => { if (captions.push(text, { speaker, ms })) say(speaker ? `${speaker}: ${text}` : text); };
let lastCapHtml = '';
function drawCaptions() {
  const v = captions.visible();
  const key = v.map((c) => `${c.speaker}|${c.text}`).join('\n');
  if (key === lastCapHtml) return;
  lastCapHtml = key;
  capEl.replaceChildren(...v.map((c) => {
    const d = document.createElement('div'); d.className = 'cap';
    if (c.speaker) { const b = document.createElement('b'); b.textContent = `${c.speaker}: `; d.append(b); }
    d.append(document.createTextNode(c.text));
    const wrap = document.createElement('div'); wrap.append(d); return wrap;
  }));
}
const hud = {
  osd: Object.assign(document.createElement('div'), { className: 'hud-osd' }),
  clock: Object.assign(document.createElement('div'), { className: 'hud-clock' }),
  tickets: Object.assign(document.createElement('div'), { className: 'hud-tickets' }),
  prompt: Object.assign(document.createElement('div'), { className: 'hud-prompt' }),
};
hudEl.append(hud.osd, hud.clock, hud.tickets, hud.prompt);
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
let lastTicketKey = '';
function drawHud(show) {
  hudEl.hidden = !show;
  if (!show) return;
  setText(hud.osd, tape && tape.state === 'play' ? 'PLAY ▶' : tape && tape.state === 'nosound' ? 'NO SOUND' : 'STOP ■');
  setText(hud.clock, `${dayLabel(shift.shiftIndex)}  ${clockLabel(shift.clockMin)}`);
  const key = shift.carried.map((t) => t.id).join('|');
  if (key !== lastTicketKey) {
    lastTicketKey = key;
    hud.tickets.replaceChildren(...shift.carried.map((t) => { const d = document.createElement('div'); const s = document.createElement('span'); s.className = 'hud-ticket'; s.textContent = ticketShort(t); d.append(s); return d; }));
  }
}

let menuStack = [];
const menus = createMenus(uiRoot, { onAction: (t, p) => onAction(t, p), say });
const touch = createTouchControls(document.body, { brand: GAME_NAME_UPPER });
touch.setMode('off');
function openMenu(name, model = {}, { push = true } = {}) {
  if (push && menus.current && menus.current !== name) menuStack.push(menus.current);
  menus.show(name, model);
  pressed.clear();
  if (PAUSING.has(name) && mode === 'driving') { mode = 'menu'; if (tape) tape.pause(); if (sfx) sfx.silence(); }
}
function closeMenus() {
  menuStack = [];
  menus.hide();
  removeCustomer();
  if (mode === 'menu') { mode = 'driving'; if (tape && musicWanted) tape.resume(); }
  last = performance.now();
}
function applySettings() {
  const s = save.settings;
  document.body.classList.toggle('ui-125', s.uiScale === 1.25);
  document.body.classList.toggle('ui-150', s.uiScale === 1.5);
  document.documentElement.style.setProperty('--cap', String(s.captionSize));
  capEl.classList.toggle('off', !s.captions);
  resize();
  if (retro) retro.setOptions({ grain: !s.lighter, lighter: s.lighter, letterbox: s.letterbox, reducedMotion: s.reducedMotion, look: quality().look });
  if (tape) { tape.setVolume(s.musicVol); tape.setHiss(s.tapeHiss); }
  if (sfx) sfx.setVolume(s.sfxVol);
  if (interior) interior.mirror.mesh.visible = !s.lighter;
}

// ---------- three.js ----------
let mirrorDrawn = 0;
let beacon = null, beaconKey = '', beaconSaidAt = -1e9, beaconSaidDir = '';
let renderer, retro, scene, camera, titleCam, interior, world, graph, map, worldLighter = null;
function webgl() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.NoToneMapping;
    return true;
  } catch { return false; }
}
const quality = () => presetFor(save.settings.quality, touchOn);
// Quality: the far plane and sky size, which the camera and the world both need. Fog density is scaled each frame (setTime resets it).
function applyQuality() {
  const q = quality();
  for (const c of [camera, titleCam]) if (c) { c.far = q.far; c.updateProjectionMatrix(); }
  const sky = world && world.group.getObjectByName('sky');
  if (sky) { sky.scale.setScalar(q.skyScale); if (q.skyScale === 1) sky.position.set(0, 0, 0); }
  if (retro) retro.setOptions({ grain: !save.settings.lighter, lighter: save.settings.lighter, look: q.look });
  applyShadows(q.shadows);
}
// Modern retro: one soft sun shadow that follows the viewer. Tall things cast it, everything but the sky catches it.
const SHADOW_SPAN = 150, SHADOW_MAP = 2048;
let shadowsOn = null, shadowedWorld = null;
function applyShadows(on) {
  if (!renderer || !world) return;
  if (shadowsOn === on && shadowedWorld === world) return;
  shadowsOn = on; shadowedWorld = world;
  renderer.shadowMap.enabled = on;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const sun = world.lights.sun;
  sun.castShadow = on;
  if (on) {
    const c = sun.shadow.camera;
    c.left = -SHADOW_SPAN / 2; c.right = SHADOW_SPAN / 2; c.top = SHADOW_SPAN / 2; c.bottom = -SHADOW_SPAN / 2; c.near = 10; c.far = 1400; c.updateProjectionMatrix();
    sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.35; sun.shadow.radius = 3;
    if (!sun.target.parent) world.group.add(sun.target);
  }
  const box = new THREE.Box3(), v = new THREE.Vector3();
  world.group.traverse((o) => {
    if (!o.isMesh || o.name === 'sky') return;
    o.receiveShadow = on;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox); box.getSize(v);
    o.castShadow = on && v.y * Math.abs(o.scale.y) > 0.4;
  });
  world.group.traverse((o) => { if (o.material && o.isMesh) o.material.needsUpdate = true; });
}
const SUN_DIR = new THREE.Vector3(-600, 300, 400).normalize();
// Modern retro, more contrast between sun and sky so the soft shadows read (setTime resets the lights each frame, like the fog).
function applyModernLight() {
  if (!shadowsOn || !world) return;
  world.lights.sun.intensity *= 1.45; world.lights.hemi.intensity *= 0.72;
}
function followSun(x, z) {
  if (!shadowsOn || !world) return;
  const step = SHADOW_SPAN / SHADOW_MAP; // snap to a shadow texel so the shadows do not swim as you move
  const tx = Math.round(x / step) * step, tz = Math.round(z / step) * step;
  const sun = world.lights.sun;
  sun.target.position.set(tx, 0, tz);
  sun.position.set(tx + SUN_DIR.x * 600, SUN_DIR.y * 600, tz + SUN_DIR.z * 600);
  sun.target.updateMatrixWorld(); 
}
function applyFog() { if (scene && scene.fog && quality().fogScale !== 1) scene.fog.density *= quality().fogScale; }
function followSky(x, z) { const sky = world && world.group.getObjectByName('sky'); if (sky && quality().skyScale !== 1) sky.position.set(x, 0, z); }
function resize() {
  layout = layoutFor(window.innerWidth, window.innerHeight, touchOn, insets());
  const root = document.documentElement.style;
  document.body.classList.toggle('touch', touchOn);
  document.body.classList.toggle('portrait', layout.portrait);
  touch.setEnabled(touchOn);
  // The handheld shell: CSS places everything from these rectangles. (Desktop leaves them unset: the view fills the window.)
  for (const [k, r] of [['b', layout.body], ['z', layout.bezel], ['s', layout.screen], ['d', layout.deck]]) {
    for (const [p, v] of [['x', 'x'], ['y', 'y'], ['w', 'w'], ['h', 'h']]) { if (touchOn && r) root.setProperty(`--${k}${p}`, `${r[v]}px`); else root.removeProperty(`--${k}${p}`); }
  }
  if (touchOn && layout.u) root.setProperty('--u', String(layout.u.toFixed(3))); else root.removeProperty('--u');
  if (touchOn && layout.col) root.setProperty('--col', `${layout.col}px`); else root.removeProperty('--col');
  if (!renderer || !retro) return;
  const q = quality();
  renderer.setSize(layout.viewW, layout.viewH, false);
  canvas.style.width = `${layout.viewW}px`; canvas.style.height = `${layout.viewH}px`;
  // Desktop keeps the old 16:9 target stretched to the window. A phone gets a target in the screen's own shape, so nothing is squashed.
  const t = touchOn ? targetSize(layout.viewW, layout.viewH, q.baseH) : { w: Math.round(q.baseH * 16 / 9), h: q.baseH, aspect: 16 / 9 };
  retro.setSize(t.w, t.h);
  retro.resize(layout.viewW, layout.viewH);
  const fov = vfovFor(save.settings.fov, t.aspect);
  for (const c of [camera, titleCam]) if (c) { c.aspect = t.aspect; c.updateProjectionMatrix(); }
  if (camera) { camera.fov = fov; camera.updateProjectionMatrix(); }
  applyQuality();
}
function buildTown() {
  if (world) scene.remove(world.group);
  standCache.clear();
  world = buildWorld(map, graph, createRng(1994), { lighter: save.settings.lighter });
  indexPorches();
  worldLighter = save.settings.lighter;
  scene.add(world.group);
  beacon = createBeacon();
  scene.add(beacon.mesh);
  scene.fog = world.fog;
  applyQuality();
}

// ---------- audio ----------
let actx = null, tape = null, sfx = null, analyser = null, musicWanted = true;
function audioUp() {
  if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const master = actx.createGain(); master.gain.value = 0.9; master.connect(actx.destination);
    analyser = actx.createAnalyser(); analyser.fftSize = 1024; master.connect(analyser);
    const musicBus = actx.createGain(); musicBus.connect(master);
    tape = createTape(actx, musicBus, { onCaption: (t) => cap(t, null, 3500) });
    sfx = createSfx(actx, master);
    applySettings();
    if (actx.state === 'suspended') actx.resume().catch(() => {});
  } catch { actx = null; }
}
function rms() {
  if (!analyser) return 0;
  const a = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(a);
  let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length);
}

// ---------- game state ----------
let mode = 'boot'; // boot | title | driving | menu | map | summary
let shift = null, car = null, rng = null, headlightsOn = true, outOfGasSaid = false, lowFuelSaid = false, lastNear = '', lastSign = '';
let customer = null, doorAddress = null;
// Where you are: in the car, on foot outside, or in the shop. mode stays 'driving' while you play on foot, so menus, pause and the map work unchanged.
let place = 'car', foot = null, shopRig = null, parkedCar = null, shopColliders = null, counterSaid = false, porchSaid = '';
const standCache = new Map();
const pressed = new Set();
const tapped = new Set(); // keys that went down since the last frame, even if already released
let prevHeld = new Set();
let hits = 0;
let last = performance.now(), fpsSmooth = 60, slowT = 0, slowFrames = 0, slowOffered = false;

// Parked in the lot out front of the shop door, nose toward the road (see sim/lot.js).
function spawnCar(fuel) {
  const p = lotSpawn(world.shopDoor, graph);
  return newCar(p.x, p.z, p.heading, fuel);
}
function clockIn(short) {
  if (worldLighter !== save.settings.lighter) buildTown();
  audioUp();
  // The seed moves on every clock-in, so a reload mid-shift never replays the same tickets and tips.
  rng = createRng(shiftSeed(save));
  save = { ...save, clockIns: save.clockIns + 1 };
  shift = startShift(save, rng, { short, map, graph });
  beaconKey = ''; beaconSaidDir = '';
  save = applyToSave(save, shift, {}); saveNow();
  car = spawnCar(save.fuel);
  resetPlace();
  sayQ.clear();
  world.porch.clear();
  outOfGasSaid = false; lowFuelSaid = false; lastNear = ''; lastSign = '';
  menus.hide(); menuStack = [];
  mode = 'driving';
  last = performance.now();
  musicWanted = save.settings.musicVol > 0;
  if (tape && musicWanted) tape.play();
  cap(`Clocked in. ${dayLabel(shift.shiftIndex)}, 4:00 PM. Two tickets on the spike.`, null, 4000);
  cap(touchOn ? "You're parked out front. Tap USE to get out and walk in to the counter to pick them up." : `You're parked out front. Press ${ikey()} to get out and walk in to the counter to pick them up.`, null, 6000);
  if (actx && actx.state !== 'running') setTimeout(() => { if (actx && actx.state !== 'running') cap('[No sound: the browser kept audio off. Captions still run.]', null, 5000); }, 1200);
}
function toTitle() {
  mode = 'title';
  resetPlace();
  sayQ.clear();
  if (tape) tape.stop();
  if (sfx) sfx.silence();
  world.porch.clear();
  removeCustomer();
  menuStack = [];
  hudEl.hidden = true;
  showTitle();
}
function showTitle() {
  beaconKey = ''; beaconSaidDir = '';
  const origin = location.origin;
  openMenu('title', {
    savingsCents: save.savingsCents, shiftsWorked: save.shiftsWorked, dayLabel: dayLabel(save.shiftsWorked),
    originNote: origin !== CANONICAL ? `Savings are kept per address. This is ${origin}; your usual jar is at ${CANONICAL}/` : null,
  }, { push: false });
}

function run(effects) {
  for (const f of effects) {
    if (f.type === 'caption') cap(f.text, f.speaker);
    else if (f.type === 'sound' && sfx) { if (f.name === 'register') sfx.register(); else if (f.name === 'door') sfx.door(); else if (f.name === 'ding') sfx.ding(); }
    else if (f.type === 'fuel') car = { ...car, fuel: Math.min(CAR.tank, car.fuel + f.gallons) };
    else if (f.type === 'save') { save = applyToSave(save, shift, { fuel: car.fuel }); saveNow(); }
    else if (f.type === 'shiftOver') cap(shift.short ? 'That was the short shift. Head back to the shop and clock out.' : "It's 9:00. Head back to the shop and clock out.", null, 6000);
    else if (f.type === 'summary') {
      save = applyToSave(save, shift, { fuel: car.fuel, summary: f.summary });
      const ok = saveNow();
      world.porch.clear();
      if (tape) tape.stop();
      if (sfx) sfx.silence();
      mode = 'summary';
      menus.hide(); menuStack = [];
      if (!quitting) openMenu('summary', { summary: f.summary, saved: ok && storageOk }, { push: false });
    }
  }
}
const dispatch = (event) => { const r = shiftReducer(shift, event, { rng, map, graph, save }); shift = r.state; run(r.effects); };
let quitting = false;

// zone checks
const ikey = () => (touchOn ? 'USE' : keyLabel((save.keys.interact || ['KeyF'])[0]));
const atPickup = () => Math.hypot(car.x - map.restaurant.entrance.x, car.z - map.restaurant.entrance.z) < FOOT.shopZone;
const atGas = () => Math.hypot(car.x - map.gas.x, car.z - map.gas.z) < GAS_R;
function nearMailboxes(r) {
  const out = [];
  for (const m of world.mailboxes) { const d = Math.hypot(m.x - car.x, m.z - car.z); if (d < r) out.push({ ...m, d }); }
  return out.sort((a, b) => a.d - b.d);
}
// A house you hold an order for is within walking distance of the car: the car can let you out here.
const houseZone = () => { const carried = new Set(shift.carried.map((t) => t.address.id)); return nearMailboxes(FOOT.houseZone).some((m) => carried.has(m.addressId)); };
// Where to stand to knock at an address: the spot nearest its porch that you can walk to from its mailbox (found once, kept).
const standFor = (id) => {
  if (!standCache.has(id)) standCache.set(id, reachableStand(world.colliders, mailboxById.get(id), porchById.get(id)));
  return standCache.get(id);
};
// Porches by id and on a 10 m grid, built once per town, so finding the porch you stand at looks at a few houses, not 401.
let mailboxById = new Map(), porchById = new Map(), porchGrid = new Map(), frameNo = 0, porchCache = { n: -1, v: null };
function indexPorches() {
  mailboxById = new Map(world.mailboxes.map((m) => [m.addressId, m]));
  porchById = new Map(); porchGrid = new Map();
  for (const a of map.addresses) {
    const p = world.porchFor(a.id); porchById.set(a.id, p);
    const k = `${Math.floor(p.x / 10)},${Math.floor(p.z / 10)}`;
    if (!porchGrid.has(k)) porchGrid.set(k, []);
    porchGrid.get(k).push(a.id);
  }
}
// The porch you are standing at, if any: one you hold an order for first, else the nearest.
function porchTarget() {
  if (place !== 'outside') return null;
  if (porchCache.n === frameNo) return porchCache.v; // asked several times a frame: work it out once
  const carried = new Set(shift.carried.map((t) => t.address.id));
  const ci = Math.floor(foot.x / 10), cj = Math.floor(foot.z / 10);
  let best = null;
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const id of porchGrid.get(`${i},${j}`) || []) {
    const pp = porchById.get(id); // the stand spot is never more than 2.2 m from its porch, so only houses within 5 m of a porch need their stand spot
    if (Math.hypot(pp.x - foot.x, pp.z - foot.z) > FOOT.porchR + 2.8) continue;
    const st = standFor(id), d = Math.hypot(st.x - foot.x, st.z - foot.z);
    if (d > FOOT.porchR) continue;
    const rank = (carried.has(id) ? 0 : 100) + d;
    if (!best || rank < best.rank) best = { id, rank, d };
  }
  porchCache = { n: frameNo, v: best };
  return best;
}
const nearCarOnFoot = () => place === 'outside' && carCircles(car).some((c) => Math.hypot(c.x - foot.x, c.z - foot.z) <= FOOT.carReach);
const doorPoint = () => world.shopDoor;
const doorDistance = () => { const d = doorPoint(); return Math.hypot(foot.x - d.x, foot.z - d.z); };
const viewer = () => (place === 'car' ? car : place === 'outside' ? foot : doorPoint());
function interactCtx() {
  const ctx = { place, carSpeed: car.speed, outOfGas: car.fuel <= 0, carried: shift.carried.length, atShopZone: false, atGas: false, houseZone: false, nearCar: false, atPorch: false, atCounter: false };
  if (place === 'car') { ctx.atShopZone = atPickup(); ctx.atGas = atGas(); ctx.houseZone = houseZone(); }
  else if (place === 'outside') { ctx.nearCar = nearCarOnFoot(); ctx.atPorch = !!porchTarget(); }
  else if (place === 'shop') ctx.atCounter = atCounter(foot.x, foot.z);
  return ctx;
}
function promptText() {
  if (mode !== 'driving') return '';
  return promptFor(interactFor(interactCtx()), ikey());
}

function resetPlace() {
  place = 'car'; foot = null; counterSaid = false; porchSaid = '';
  if (shopRig) shopRig.group.visible = false;
  if (parkedCar) parkedCar.show(false);
  if (world) world.group.visible = true;
}
// A quick fade up from black when you pass through the shop door. Reduced motion: none.
function doorFade() {
  if (save.settings.reducedMotion) return;
  fadeEl.classList.add('on');
  void fadeEl.offsetWidth; // let the black frame land before it fades out
  fadeEl.classList.remove('on');
}
function getOut() {
  const free = (x, z) => !overlaps(world.colliders, x, z, 0.6) && !carCircles(car).some((c) => Math.hypot(c.x - x, c.z - z) < c.r + FOOT.radius);
  const spot = exitSpot(car, free);
  if (!spot) { cap(FOOT_LINES.noRoom); return; }
  place = placeAfter(place, 'exitCar');
  car = { ...car, speed: 0, steer: 0, cruise: null, pedal: 0, brakePedal: 0, accel: 0, yawRate: 0, latAccel: 0 };
  foot = newFoot({ x: spot.x, z: spot.z, heading: spot.heading, place, armed: false });
  parkedCar.place(car); parkedCar.show(true);
  if (sfx) { sfx.silence(); sfx.door(); }
  beaconKey = '';
  cap(FOOT_LINES.getOut);
}
function getIn() {
  place = placeAfter(place, 'enterCar');
  foot = null; porchSaid = '';
  parkedCar.show(false);
  if (sfx) sfx.door();
  beaconKey = '';
  cap(FOOT_LINES.getIn);
}
function enterShop() {
  place = placeAfter(place, 'enterShop');
  foot = newFoot({ x: SHOP.spawn.x, z: SHOP.spawn.z, heading: SHOP.spawn.heading, place, armed: false });
  world.group.visible = false; parkedCar.show(false); shopRig.group.visible = true;
  counterSaid = false; beaconKey = '';
  if (sfx) sfx.door();
  doorFade();
  cap(FOOT_LINES.enterShop(GAME_NAME)); cap(FOOT_LINES.insideShop, null, 4500);
}
function leaveShop() {
  const d = doorPoint();
  const free = (x, z) => !overlaps(world.colliders, x, z, FOOT.radius + 0.1);
  let x = d.x + d.nx * 1.6, z = d.z + d.nz * 1.6;
  for (let i = 0; i <= 6; i++) { // 1.6 m out, then further out in 0.4 m steps up to 4.0 m, checking every candidate
    const k = 1.6 + i * 0.4, cx = d.x + d.nx * k, cz = d.z + d.nz * k;
    if (free(cx, cz)) { x = cx; z = cz; break; }
  }
  place = placeAfter(place, 'leaveShop');
  foot = newFoot({ x, z, heading: Math.atan2(d.nx, -d.nz), place, armed: false });
  world.group.visible = true; parkedCar.show(true); shopRig.group.visible = false;
  beaconKey = '';
  if (sfx) sfx.door();
  doorFade();
  cap(FOOT_LINES.leaveShop);
}

function interact() {
  const a = interactFor(interactCtx());
  if (a === 'rescue') return openMenu('rescue', { savingsCents: shift.savingsCents });
  if (a === 'getOut') return getOut();
  if (a === 'getIn') return getIn();
  if (a === 'gas') return openMenu('gas', { fuel: car.fuel, tank: CAR.tank, savingsCents: shift.savingsCents, price: GAS_CENTS_PER_GAL });
  if (a === 'counter') return openPickup();
  if (a === 'knock') {
    const t = porchTarget();
    doorAddress = map.addresses.find((x) => x.id === t.id);
    showCustomer(doorAddress);
    if (sfx) sfx.door();
    openMenu('door', { title: `At the door of number ${doorAddress.number}`, lines: [{ text: 'You knock. Someone shuffles to the door.' }], canDeliver: true, onFoot: true });
  }
}
function openPickup() {
  openMenu('pickup', pickupModel(shift, MAX_CARRIED), { push: false });
}
function showCustomer(a) {
  removeCustomer();
  customer = makeTeen(createRng(a.id.length * 31 + Number.parseInt(a.number, 10) || 7), { role: 'customer' });
  const p = world.porchFor(a.id);
  customer.position.set(p.x, 0, p.z);
  customer.rotation.y = p.face;
  scene.add(customer);
}
function removeCustomer() { if (customer) { scene.remove(customer); customer = null; } }
function resetCar() {
  const p = findResetPoint(graph, world.colliders, car.x, car.z, 1.4, car.heading);
  if (!p) return;
  car = { ...car, x: p.x, z: p.z, heading: p.heading, speed: 0, steer: 0, cruise: null, pedal: 0 };
  cap('Back on the road.');
}
function pauseModel() {
  return { day: dayLabel(shift.shiftIndex), clock: clockLabel(shift.clockMin), savingsCents: shift.savingsCents, carried: shift.carried.map(ticketShort) };
}
function howtoModel(firstRun) { return { firstRun, easyMap: save.settings.easyMap, keys: save.keys, touch: touchOn }; }
function settingsModel() { return { settings: { ...save.settings }, quality: resolveQuality(save.settings.quality, touchOn) }; }
let controlsMessage = '';
function controlsModel() { return { keys: save.keys, message: controlsMessage, touch: touchOn }; }

function onAction(type, p) {
  p = p || {}; // most menu buttons pass null: the Back button used to throw on p.from when clicked or tapped
  switch (type) {
    case 'clockIn': case 'clockInShort':
      if (!save.settings.seenHowTo) { pendingShort = type === 'clockInShort'; howtoFirstRun = true; openMenu('howto', howtoModel(true)); return; }
      clockIn(type === 'clockInShort'); return;
    case 'howtoDone': save.settings.seenHowTo = true; saveNow(); clockIn(pendingShort); return;
    case 'howto': howtoFirstRun = false; openMenu('howto', howtoModel(false)); return;
    case 'settings': openMenu('settings', settingsModel()); return;
    case 'controls': controlsMessage = ''; openMenu('controls', controlsModel()); return;
    case 'controlsRefresh': menus.show('controls', controlsModel()); return;
    case 'credits': openMenu('credits'); return;
    case 'setting': {
      save.settings = { ...save.settings, [p.key]: p.value };
      applySettings();
      saveNow();
      if (!p.live) menus.show(menus.current, menus.current === 'howto' ? howtoModel(howtoFirstRun) : settingsModel());
      return;
    }
    case 'remap': {
      const r = remap(save.keys, p.action, p.code);
      controlsMessage = r.conflict ? `That key already does: ${ACTION_LABELS[r.conflict]}` : `${ACTION_LABELS[p.action]} is now ${p.code.replace(/^Key/, '')}.`;
      if (!r.conflict) { save.keys = r.keys; saveNow(); }
      menus.show('controls', controlsModel());
      return;
    }
    case 'resetKeys': save.keys = resetKeys(); saveNow(); controlsMessage = 'Keys are back to the defaults.'; menus.show('controls', controlsModel()); return;
    case 'back': {
      const from = p.from || menus.current;
      if (from === 'pause') return closeMenus();
      if (from === 'map' ) return closeMap();
      if (from === 'summary') return;
      if (['pickup', 'door', 'gas', 'rescue', 'clockOut', 'confirmEnd'].includes(from)) return closeMenus();
      const prev = menuStack.pop();
      if (!prev || prev === 'title') return mode === 'title' ? showTitle() : closeMenus();
      if (prev === 'pause') return menus.show('pause', pauseModel());
      if (prev === 'settings') return menus.show('settings', settingsModel());
      return menus.show(prev, {});
    }
    case 'close': return closeMenus();
    case 'resume': return closeMenus();
    case 'take': dispatch({ type: 'take', ids: p.ids }); for (const t of shift.carried) standFor(t.address.id); /* warm the flood fill now, in the menu, not mid-walk */ openPickup(); return;
    case 'clockOutAsk': {
      const worked = Math.max(0, Math.min(shift.clockMin, shift.capMin) - 960);
      const text = `It is ${clockLabel(shift.clockMin)}. You will be paid ${formatCents(wageCents(worked))} for ${Math.floor(worked / 60)} hours and ${Math.round(worked % 60)} minutes.${shift.carried.length ? ' Orders still in the car go to the night crew.' : ''}${shift.clockMin > shift.capMin ? ` Pay stopped at ${clockLabel(shift.capMin)}.` : ''}`;
      openMenu('clockOut', { text, onFoot: place !== 'car' }, { push: false });
      return;
    }
    case 'clockOut': dispatch({ type: 'clockOut' }); return;
    case 'endEarlyAsk': openMenu('confirmEnd', { quit: false, onFoot: place !== 'car' }, { push: false }); return;
    case 'quitAsk': openMenu('confirmEnd', { quit: true, onFoot: place !== 'car' }, { push: false }); return;
    case 'endEarly': dispatch({ type: 'endEarly' }); return;
    case 'quit': quitting = true; dispatch({ type: 'endEarly' }); quitting = false; toTitle(); return;
    case 'toTitle': toTitle(); return;
    case 'reset': if (place !== 'car') { closeMenus(); cap(FOOT_LINES.onFootReset); return; } resetCar(); closeMenus(); return;
    case 'refuel': dispatch({ type: 'refuel', gallons: p.gallons }); openMenu('gas', { fuel: car.fuel, tank: CAR.tank, savingsCents: shift.savingsCents, price: GAS_CENTS_PER_GAL }, { push: false }); return;
    case 'rescue': dispatch({ type: 'rescue' }); outOfGasSaid = false; closeMenus(); cap('Kyle pulls up in his mom\'s car with a red can.', 'Kyle'); return;
    case 'deliver': {
      if (!doorAddress) return closeMenus();
      const before = shift.deliveries.length;
      const r = shiftReducer(shift, { type: 'deliver', addressId: doorAddress.id }, { rng, map, graph, save });
      shift = r.state; run(r.effects.filter((f) => f.type !== 'caption')); // the door panel shows the lines
      const lines = r.effects.filter((f) => f.type === 'caption').map((f) => ({ speaker: f.speaker, text: f.text }));
      say(lines.map((l) => (l.speaker ? `${l.speaker}: ${l.text}` : l.text)).join(' '));
      if (shift.deliveries.length > before) world.porch.off(doorAddress.id);
      menus.show('door', { title: `At the door of number ${doorAddress.number}`, lines, canDeliver: false, onFoot: place !== 'car' });
      return;
    }
    case 'closeMap': return closeMap();
    case 'mapZoom': return zoomMap(p.d);
    case 'retry': location.reload(); return;
    default: return;
  }
}
let pendingShort = false, howtoFirstRun = false;

// ---------- paper map ----------
const mapCanvas = document.createElement('canvas');
let mapZoom = 1, mapPan = { x: 0, y: 0 }, mapDrawnFor = null;
mapCanvas.setAttribute('role', 'img');
mapCanvas.setAttribute('aria-label', 'Paper street map of Monroe, 2004. No marker for you. The street index is in the list after it.');
function openMap() {
  const me = viewer();
  const dot = save.settings.easyMap ? { x: me.x, z: me.z } : null;
  const bt = save.settings.beacon && shift ? currentBeacon() : null;
  const key = `${dot ? `${Math.round(dot.x / 20)},${Math.round(dot.z / 20)}` : 'none'}|${bt ? `${bt.x},${bt.z}` : 'nobeacon'}`;
  if (mapDrawnFor !== key) {
    mapCanvas.width = MAP_SIZE + 640; mapCanvas.height = MAP_SIZE;
    drawPaperMap(mapCanvas.getContext('2d'), map, graph, { easyMapDot: dot, size: MAP_SIZE, panelW: 640, beacon: bt });
    mapDrawnFor = key;
  }
  mode = 'map';
  menus.show('map', { canvas: mapCanvas, index: streetIndex(map), touch: touchOn });
  if (touchOn) { mapZoom = layout.portrait ? 1.6 : 1; mapPan = { x: 0, y: 0 }; clampMapPan(true); }
  if (bt && bt.kind === 'delivery') centerMapOn(bt); // the paper opens on the house you are headed for, rings and all
  applyMapView();
  pressed.clear();
}
// Pan and zoom the open paper so a world point sits in the middle of the frame (the frame is the paper's visible window).
function centerMapOn(pt) {
  mapZoom = touchOn ? 2.5 : 2;
  mapCanvas.style.transform = 'none'; // measure the paper at rest
  const fr = mapCanvas.parentElement ? mapCanvas.parentElement.getBoundingClientRect() : null, cr = mapCanvas.getBoundingClientRect();
  const w = cr.width || 1, h = cr.height || 1;
  const fcx = (fr ? fr.width / 2 - (cr.left - fr.left) : w / 2), fcy = (fr ? fr.height / 2 - (cr.top - fr.top) : h / 2); // frame centre, in canvas offsets
  // transform-origin is the canvas's top-left, so a point at canvas offset c shows at zoom * (c + pan)
  const cx = ((pt.x + SPAN / 2) / SPAN) * (w * MAP_SIZE / (MAP_SIZE + 640)), cy = ((pt.z + SPAN / 2) / SPAN) * h;
  mapPan = { x: fcx / mapZoom - cx, y: fcy / mapZoom - cy };
}
// Touch only: keep the paper inside its frame. (Keyboard panning stays as it was.)
function clampMapPan(center = false) {
  if (!touchOn) return;
  const w = mapCanvas.clientWidth || 1, h = mapCanvas.clientHeight || 1;
  const frame = mapCanvas.parentElement ? mapCanvas.parentElement.getBoundingClientRect() : { width: w, height: h };
  const lo = (size, view) => Math.min(0, view / mapZoom - size);
  const lx = lo(w, Math.min(w, frame.width || w)), ly = lo(h, Math.min(h, frame.height || h));
  if (center) { mapPan.x = lx / 2; mapPan.y = ly / 2; }
  mapPan.x = Math.max(lx, Math.min(0, mapPan.x)); mapPan.y = Math.max(ly, Math.min(0, mapPan.y));
}
function applyMapView() { clampMapPan(); mapCanvas.style.transform = `scale(${mapZoom}) translate(${mapPan.x}px, ${mapPan.y}px)`; }
function zoomMap(d) { mapZoom = Math.max(1, Math.min(touchOn ? 5 : 3, mapZoom + d)); applyMapView(); }
// One finger pans the paper, two fingers pinch it.
{
  const ptrs = new Map(); let pinch = 0;
  mapCanvas.addEventListener('pointerdown', (e) => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { mapCanvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } pinch = 0; });
  mapCanvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const nx = e.clientX, ny = e.clientY;
    if (ptrs.size === 1) { mapPan.x += (nx - p.x) / mapZoom; mapPan.y += (ny - p.y) / mapZoom; }
    p.x = nx; p.y = ny;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomMap((d - pinch) / 120); pinch = d; return; }
    applyMapView();
  });
  const end = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) mapCanvas.addEventListener(t, end);
}
function closeMap() { menus.hide(); mode = 'driving'; last = performance.now(); }

// ---------- input ----------
const isAction = (code, a) => (save.keys[a] || []).includes(code);
window.addEventListener('keydown', (e) => {
  if (menus.capturing) return;
  if (mode === 'map') {
    if (isAction(e.code, 'map') || e.code === 'Escape') { e.preventDefault(); closeMap(); return; }
    const step = 120 / mapZoom;
    if (e.key === '+' || e.key === '=') mapZoom = Math.min(3, mapZoom + 0.5);
    else if (e.key === '-') mapZoom = Math.max(1, mapZoom - 0.5);
    else if (isAction(e.code, 'left')) mapPan.x += step;
    else if (isAction(e.code, 'right')) mapPan.x -= step;
    else if (isAction(e.code, 'gas')) mapPan.y += step;
    else if (isAction(e.code, 'brake')) mapPan.y -= step;
    else if (isAction(e.code, 'pause')) { e.preventDefault(); menus.hide(); mode = 'driving'; openMenu('pause', pauseModel(), { push: false }); return; }
    else return;
    e.preventDefault(); applyMapView(); return;
  }
  if (menus.current) {
    if (menus.current === 'pause' && isAction(e.code, 'pause')) { e.preventDefault(); closeMenus(); }
    return; // the menu handles its own keys
  }
  if (mode !== 'driving') return;
  if (ACTIONS.some((a) => isAction(e.code, a)) || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  pressed.add(e.code);
  tapped.add(e.code);
});
window.addEventListener('keyup', (e) => { pressed.delete(e.code); });
const autoPause = () => {
  if (mode === 'driving' || mode === 'map') { if (mode === 'map') { menus.hide(); mode = 'driving'; } openMenu('pause', pauseModel(), { push: false }); }
};
// Closing the tab mid-shift must not lose the wage: bank it (idempotent) whenever the page may be going away.
const bankWage = () => { if (shift && !shift.ended && (mode === 'driving' || mode === 'menu' || mode === 'map')) dispatch({ type: 'checkpoint' }); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { bankWage(); autoPause(); } });
window.addEventListener('pagehide', bankWage);
window.addEventListener('blur', autoPause);
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
window.addEventListener('touchstart', () => { if (!touchOn) { touchOn = true; resize(); } }, { passive: true, once: true });
// iOS Safari ignores user-scalable=no: stop pinch and double-tap zoom on the page itself (the map handles its own pinch).
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault());

function handleEdges(edges, held) {
  for (const a of edges) {
    if (a === 'pause') { openMenu('pause', pauseModel(), { push: false }); return; }
    if (a === 'interact') interact();
    else if (a === 'map') { openMap(); return; }
    else if (a === 'tape' && tape) { if (tape.state === 'play' || tape.state === 'nosound') { tape.stop(); musicWanted = false; } else { audioUp(); tape.play(); musicWanted = true; } }
    else if (a === 'next' && tape) tape.next();
    else if (a === 'lights' && place === 'car') { headlightsOn = !headlightsOn; cap(headlightsOn ? '[Headlights on]' : '[Headlights off]'); }
    else if (a === 'reset') { if (place !== 'car') cap(FOOT_LINES.onFootReset); else if (Math.abs(car.speed) < STOP_V) resetCar(); else cap(touchOn ? 'Stop first, then tap ROAD in the ... tray.' : 'Stop first, then press R to get back on the road.'); }
    if (menus.current) return;
  }
  if (sfx) sfx.horn(place === 'car' && held.has('horn'));
}

// ---------- on foot ----------
const currentBeacon = () => (place === 'car' ? beaconTarget(car, shift.carried, map.restaurant, GAME_NAME) : place === 'outside' ? footBeaconTarget(foot, car, doorPoint(), shift.carried, GAME_NAME, shift.waiting.length) : null);
function placeEye() {
  const bob = walkBob(foot, save.settings.reducedMotion); // never any with reduced motion
  const inShop = place === 'shop';
  interior.group.position.set((inShop ? ORIGIN.x : 0) + foot.x, 0, (inShop ? ORIGIN.z : 0) + foot.z);
  interior.group.rotation.y = -foot.heading;
  camera.position.set(0, FOOT.eye + bob, 0);
  camera.rotation.set(-0.1, 0, 0); // eyes a touch down, so the counter top shows
}
function footFrame(dt, input, walking) {
  const w = walking ? walkInput(input) : { fwd: 0, turn: 0, strafe: 0 };
  const prevPhase = foot.phase;
  foot = stepFoot(foot, w, dt, { colliders: place === 'shop' ? shopColliders : world.colliders, circles: place === 'outside' ? carCircles(car) : [] });
  if (sfx && stepped(prevPhase, foot.phase)) sfx.step(place === 'shop');
  const dd = place === 'outside' ? doorDistance() : 99;
  const dc = doorCheck(foot, place === 'outside'
    ? { doorDist: dd, facing: doorFacing(foot, doorPoint()), inDoorway: false, awayFromDoor: dd > FOOT.doorR + 0.8 }
    : { doorDist: 99, facing: false, inDoorway: inDoorway(foot.x, foot.z), awayFromDoor: foot.z < SHOP.rearmZ });
  foot.armed = dc.armed;
  if (dc.event === 'enterShop') enterShop();
  else if (dc.event === 'leaveShop') leaveShop();
  if (place === 'shop') {
    const at = atCounter(foot.x, foot.z);
    if (at && !counterSaid) { counterSaid = true; cap(FOOT_LINES.atCounter); } else if (!at) counterSaid = false;
  } else {
    const p = shift.carried.length ? porchTarget() : null;
    if (p && p.id !== porchSaid) { const a = map.addresses.find((x) => x.id === p.id); if (a) cap(FOOT_LINES.atPorch(a.number)); }
    porchSaid = p ? p.id : '';
  }
  dispatch({ type: 'tick', realSec: dt }); // the shift clock never stops on foot
}

// ---------- loop ----------
let titleT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (dt > 0) fpsSmooth += (1 / Math.max(dt, 1 / 240) - fpsSmooth) * 0.05;
  const t = now / 1000;
  frameNo++;
  if (!world) return;
  world.update(t);
  if (mode === 'title' || mode === 'boot') {
    titleT += dt;
    touch.setMode('off');
    const r = map.restaurant, a = titleT * (save.settings.reducedMotion ? 0.01 : 0.035) + 2.2;
    titleCam.position.set(r.x + Math.cos(a) * 34, 7, r.z + Math.sin(a) * 34);
    titleCam.lookAt(r.x, 3, r.z);
    world.setTime(1065); applyFog(); applyModernLight(); world.setDark(false);
    followSky(r.x, r.z); followSun(r.x, r.z);
    if (beacon) beacon.hide();
    interior.group.visible = false;
    retro.render(scene, titleCam, t);
    drawCaptions(); drawHud(false);
    return;
  }
  if (!shift) return;
  let input = { throttle: 0, brake: 0, steer: 0, cruiseToggle: false, lookX: 0, held: new Set(), edges: [] };
  const pad = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g) || null : null;
  if (mode === 'driving') {
    input = inputFrom(new Set([...pressed, ...tapped]), save.keys, pad, prevHeld);
    if (touchOn) {
      const ti = touchInput(touch.state, place !== 'car');
      input = { ...input, steer: Math.max(-1, Math.min(1, input.steer + ti.steer)), throttle: Math.max(input.throttle, ti.throttle), brake: Math.max(input.brake, ti.brake), walkY: input.walkY + ti.walkY, strafe: input.strafe + ti.strafe, edges: [...input.edges, ...touch.takeEdges()], held: new Set(input.held) };
      if (touch.state.horn) input.held.add('horn');
      if (place !== 'car' && foot) { const dh = touch.takeLook(); if (dh) foot = { ...foot, heading: foot.heading + dh }; }
    }
    prevHeld = input.held;
    handleEdges(input.edges, input.held);
  } else prevHeld = new Set();
  tapped.clear();
  document.body.classList.toggle('menu-open', !!menus.current);
  if (touchOn) { touch.setMode(mode === 'driving' ? (place === 'car' ? 'car' : 'foot') : 'off'); if (mode !== 'driving') { touch.takeEdges(); touch.takeLook(); } }
  const onFoot = place !== 'car'; // after the input: getting in or out of the car changes it this frame
  interior.group.visible = !onFoot;
  const simulating = mode === 'driving' || mode === 'map';
  const moving = simulating && !onFoot; // the car's physics: not while you are on foot (the engine is off, no fuel burns)
  if (simulating && onFoot) footFrame(dt, input, mode === 'driving');
  if (moving) {
    const surface = world.isLot(car.x, car.z) || graph.roadAt(car.x, car.z) ? 'road' : 'grass';
    const px = car.x, pz = car.z;
    const fuelBefore = car.fuel;
    car = stepCar(car, mode === 'map' ? { throttle: 0, brake: 0, steer: 0 } : input, dt, surface);
    const hit = resolve(world.colliders, car, px, pz);
    if (hit.hit) hits++;
    if (hit.hit) car = { ...car, x: hit.x, z: hit.z, speed: car.speed * hit.speedScale, heading: deflectHeading(car.heading, car.speed, hit.nx, hit.nz), cruise: hit.speedScale < 0.5 ? null : car.cruise };
    if (fuelBefore > 0 && car.fuel === 0) { cap('[Engine sputters]'); if (sfx) sfx.sputter(); }
    if (car.fuel < 1 && !lowFuelSaid && car.fuel > 0) { lowFuelSaid = true; cap('Fuel is low. The gas station is next to the shop.', null, 5000); }
    if (car.fuel <= 0 && Math.abs(car.speed) < 0.3 && !outOfGasSaid) { outOfGasSaid = true; cap(touchOn ? 'Out of gas. Tap USE to call the shop.' : 'Out of gas. Press F to call the shop.', null, 6000); }
    dispatch({ type: 'tick', realSec: dt });
    if (sfx) { sfx.engine(car.rpm, car.pedal, car.fuel > 0); sfx.tires(surface, car.speed); }
    // nearby text for the low-res eye: mailbox numbers and street signs
    if (Math.abs(car.speed) < 9) {
      const m = nearMailboxes(8)[0];
      const id = m ? m.addressId : '';
      if (id && id !== lastNear) { const a = map.addresses.find((x) => x.id === m.addressId); cap(`Mailbox: ${a.number}`, null, 2600); }
      lastNear = id;
    }
    let sign = '';
    for (const s of world.signs) if (Math.hypot(s.x - car.x, s.z - car.z) < 16) { sign = s.text; break; }
    if (sign && sign !== lastSign) cap(`Sign: ${sign}`, null, 3000);
    lastSign = sign;
    if (fpsSmooth < 40 && !save.settings.lighter && !slowOffered) { slowT += dt; slowFrames++; if (slowT > 5) { slowOffered = true; cap('Running slow? Lighter effects (Settings) turns off the mirror and grain and plants fewer trees.', null, 8000); } } else slowT = 0;
  }
  const dark = isDark(shift.clockMin);
  world.setTime(shift.clockMin);
  applyFog(); applyModernLight();
  world.setDark(dark);
  { const me = viewer(); followSky(me.x, me.z); followSun(me.x, me.z); }
  const want = new Set(shift.carried.map((x) => x.address.id));
  for (const id of world.porch.active()) if (!want.has(id)) world.porch.off(id);
  for (const id of want) world.porch.on(id);
  if (beacon) {
    const bt = save.settings.beacon && !shift.ended && mode !== 'summary' ? currentBeacon() : null;
    if (bt) {
      const me = viewer();
      beacon.place(bt.x, bt.z, me.x, me.z, t, save.settings.reducedMotion);
      // say it when the target changes; say the compass word again only if it differs from the last one said (at most every 12 s)
      const key = `${bt.kind}:${bt.label}`;
      if (key !== beaconKey) { beaconKey = key; beaconSaidAt = t; beaconSaidDir = bt.dir; cap(beaconCaption(bt), null, 4500); }
      else if (t - beaconSaidAt > 12 && beaconSaidDir !== bt.dir) { beaconSaidAt = t; beaconSaidDir = bt.dir; say(beaconCaption(bt)); }
    } else { beacon.hide(); beaconKey = ''; beaconSaidDir = ''; }
  }
  if (onFoot) {
    placeEye();
    shopRig.setOrders(shift.waiting);
    if (place === 'shop') shopRig.update(t);
  } else interior.update(car, input, moving ? dt : 0, { reduced: save.settings.reducedMotion, dark, headlights: headlightsOn });
  interior.setClock(clockLabel(shift.clockMin).replace(/ (AM|PM)$/, ''));
  interior.setTape({ label: tape ? `DRIVE MIX '04  ${tape.song.side}${tape.song.n}` : "DRIVE MIX '04", state: tape ? (tape.state === 'paused' ? 'stop' : tape.state) : 'nosound' });
  if (tape) tape.tick();
  if (!onFoot && !save.settings.lighter && (moving || mirrorDrawn < 3)) {
    mirrorDrawn++; // draw a few frames even when parked so the glass is never an empty texture
    interior.mirror.mesh.visible = false;
    renderer.setRenderTarget(interior.mirror.target);
    renderer.render(scene, interior.mirror.camera);
    renderer.setRenderTarget(null);
    interior.mirror.mesh.visible = true;
  }
  retro.render(scene, camera, t);
  setText(hud.prompt, promptText());
  if (touchOn && mode === 'driving') { const a = interactFor(interactCtx()); touch.setUse(useLabel(a), !!a); }
  drawHud(mode === 'driving' || mode === 'map');
  drawCaptions();
}

// Compile the shop's shaders now, with the world hidden, so the first walk through the door does not stall on them.
function warmUp() {
  try {
    world.group.visible = false; shopRig.group.visible = true; parkedCar.show(true); interior.group.visible = false;
    renderer.compile(scene, camera);
  } catch { /* a driver that cannot precompile just compiles on first use */ }
  world.group.visible = true; shopRig.group.visible = false; parkedCar.show(false);
}

// ---------- boot ----------
async function boot() {
  if (!webgl()) {
    menus.show('error', { title: 'This game needs WebGL.', text: 'Try Firefox or Chrome with hardware acceleration on.' });
    return;
  }
  retro = createRetro(renderer, { width: 480, height: 270 });
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(vfovFor(save.settings.fov, 16 / 9), 16 / 9, 0.12, 3500);
  titleCam = new THREE.PerspectiveCamera(55, 16 / 9, 0.5, 3500);
  interior = createInterior(camera);
  scene.add(interior.group);
  shopRig = createShop(); shopRig.group.visible = false; scene.add(shopRig.group);
  shopColliders = createShopColliders();
  parkedCar = createParkedCar(); scene.add(parkedCar.group);
  resize();
  applySettings();
  if (!storageOk) menus.banner('Savings will not be kept in this window.');
  menus.show('error', { title: 'Loading the town map', text: 'Monroe, Connecticut, 2004. One moment.' });
  try {
    const res = await fetch('data/map.json');
    if (!res.ok) throw new Error(String(res.status));
    map = await res.json();
    if (!map || map.version !== 1 || !Array.isArray(map.roads)) throw new Error('bad map');
  } catch {
    menus.show('error', { title: 'Could not load the town map', text: 'The file data/map.json did not load. Check that the game server is running, then retry.', retry: true });
    return;
  }
  graph = createGraph(map);
  buildTown();
  warmUp();
  if (status === 'corrupt') cap('Your old save could not be read. It was set aside and a new one started.', null, 8000);
  mode = 'title';
  showTitle();
  last = performance.now();
  requestAnimationFrame(frame);
}

if (DEBUG) {
  window.__ap = {
    state: () => ({
      mode, menu: menus.current, ready: !!world,
      car: car && { x: car.x, z: car.z, heading: car.heading, speed: car.speed, fuel: car.fuel, gear: car.gear },
      clock: shift && shift.clockMin, savings: save.savingsCents, shifts: save.shiftsWorked,
      waiting: shift ? shift.waiting.length : 0, carried: shift ? shift.carried.length : 0,
      touchMode: touch.mode, touchOn, layout, tape: tape ? tape.state : null, rms: rms(), audio: actx ? actx.state : null,
      sway: interior ? { ...interior.sway } : null, storageOk,
      restaurant: map && map.restaurant, gas: map && map.gas, hits,
      place, foot: foot && { x: foot.x, z: foot.z, heading: foot.heading, place: foot.place }, atCounter: place === 'shop' && foot ? atCounter(foot.x, foot.z) : false,
      prompt: hud.prompt.textContent, door: world && world.shopDoor, waitingIds: shift ? shift.waiting.map((t) => t.id) : [],
      nearestRoad: car && graph ? graph.nearestRoadPoint(car.x, car.z) : null,
    }),
    press(code, ms = 120) { pressed.add(code); tapped.add(code); setTimeout(() => pressed.delete(code), ms); },
    release(code) { pressed.delete(code); },
    setFuel(g) { if (car) car = { ...car, fuel: g }; },
    setSavings(c) { if (shift) shift = { ...shift, savingsCents: c }; },
    teleport(x, z, heading = 0) { if (car) car = { ...car, x, z, heading, speed: 0, steer: 0, cruise: null }; },
    fps: () => Math.round(fpsSmooth),
    shadows: (on) => { if (on !== undefined) applyShadows(!!on); return { on: shadowsOn, casters: (() => { let n = 0; world.group.traverse((o) => { if (o.castShadow) n++; }); return n; })() }; },
    action: (type, payload) => onAction(type, payload),
    setClock: (min) => { if (shift) shift = { ...shift, clockMin: min }; },
    carried: () => (shift ? shift.carried.map((x) => ({ id: x.address.id, x: x.address.x, z: x.address.z, roadX: x.address.roadX, roadZ: x.address.roadZ })) : []),
    mailbox: (id) => world.mailboxes.find((m) => m.addressId === id) || null,
    openMap: () => openMap(),
    // a spot in the middle of the longest straight piece of a named road, facing along it
    spot(name) {
      let best = null;
      for (const r of map.roads) if (r.name === name) for (let i = 0; i < r.pts.length - 1; i++) {
        const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
        if (!best || L > best.L) best = { L, x: (ax + bx) / 2, z: (az + bz) / 2, heading: Math.atan2(bx - ax, -(bz - az)) };
      }
      return best;
    },
    // 6 m from the shop's nearest wall, facing it
    wallSpot() {
      const e = map.restaurant.entrance, r = map.restaurant;
      const dx = r.x - e.x, dz = r.z - e.z, L = Math.hypot(dx, dz);
      return { x: e.x - (dx / L) * 3, z: e.z - (dz / L) * 3, heading: Math.atan2(dx, -dz) };
    },
    stuck: () => (car ? overlaps(world.colliders, car.x, car.z, 1.3) : null),
    // on foot: put the walker somewhere (local shop coordinates inside the shop), a point 6 m out from the shop door facing it, a porch stand spot, and a spot by the car
    // a point 3 m from the porch stand with a clear straight walk to it, facing it
    approach(id, dist = 3) {
      const st = standFor(id);
      for (let a = 0; a < 16; a++) {
        const x = st.x + Math.cos((a * Math.PI) / 8) * dist, z = st.z + Math.sin((a * Math.PI) / 8) * dist;
        let ok = true;
        for (let k = 0; k <= 12 && ok; k++) ok = !overlaps(world.colliders, x + ((st.x - x) * k) / 12, z + ((st.z - z) * k) / 12, 0.45);
        if (ok) return { x, z, heading: Math.atan2(st.x - x, -(st.z - z)) };
      }
      return null;
    },
    teleportFoot(x, z, heading = 0) { if (foot) foot = { ...foot, x, z, heading }; },
    doorSpot(dist = 6) { const d = world.shopDoor; return { x: d.x + d.nx * dist, z: d.z + d.nz * dist, heading: Math.atan2(-d.nx, d.nz) }; },
    porchSpot(id) { const st = standFor(id), p = world.porchFor(id); return { x: st.x, z: st.z, heading: Math.atan2(p.x - st.x, -(p.z - st.z)) }; },
    carSpot(dist = 5) { return { x: car.x - Math.cos(car.heading) * dist, z: car.z - Math.sin(car.heading) * dist, heading: car.heading + Math.PI / 2 }; },
    shopSpawn: () => ({ x: SHOP.spawn.x, z: SHOP.spawn.z }),
    counterSpot: (dist = 3) => ({ x: 0, z: SHOP.counter.z1 + dist, heading: 0 }),
  };
}

boot();
