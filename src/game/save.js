// The one save, in localStorage under americanpie.save.v1. Every field is checked on load; nothing in it is trusted.
import { resetKeys, sanitizeKeys } from '../input/controls.js';

export const SAVE_KEY = 'americanpie.save.v1';
export const BAD_KEY = 'americanpie.save.v1.bad';
export const CENTS_CAP = 10_000_000;

/** @typedef {{musicVol:number, sfxVol:number, captions:boolean, captionSize:number, reducedMotion:boolean, letterbox:boolean, fov:number, uiScale:number, easyMap:boolean, lighter:boolean, tapeHiss:boolean, seenHowTo:boolean, shiftClock:'timed'|'open', beacon:boolean, quality:'auto'|'full'|'phone'|'modern'}} Settings */
export const DEFAULT_SETTINGS = Object.freeze({
  musicVol: 0.4, sfxVol: 0.7, captions: true, captionSize: 1, reducedMotion: false, letterbox: false,
  fov: 70, uiScale: 1, easyMap: false, lighter: false, tapeHiss: true, seenHowTo: false, shiftClock: 'timed', beacon: true, quality: 'auto',
});
export const SHIFT_CLOCKS = Object.freeze(['timed', 'open']);
export const QUALITIES = Object.freeze(['auto', 'full', 'phone', 'modern']);
const RANGES = { musicVol: [0, 1], sfxVol: [0, 1], captionSize: [1, 2], fov: [60, 90], uiScale: [1, 1.5] };

export function defaultSave() {
  return {
    v: 1, savingsCents: 0, shiftsWorked: 0, clockIns: 0, fuel: 7,
    week: { index: -1, bigShift: 0, bigFrom: 0, paid: true },
    settings: { ...DEFAULT_SETTINGS }, keys: resetKeys(), history: [],
  };
}

const cents = (v) => (typeof v !== 'number' || Number.isNaN(v) || v < 0 ? 0 : v > CENTS_CAP ? CENTS_CAP : Number.isInteger(v) ? v : 0);
const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);

function cleanSettings(s) {
  const out = { ...DEFAULT_SETTINGS };
  if (!s || typeof s !== 'object') return out;
  for (const k of Object.keys(DEFAULT_SETTINGS)) {
    const v = s[k], d = DEFAULT_SETTINGS[k];
    if (typeof d === 'boolean' && typeof v === 'boolean') out[k] = v;
    if (k === 'shiftClock') { if (SHIFT_CLOCKS.includes(v)) out[k] = v; continue; }
    if (k === 'quality') { if (QUALITIES.includes(v)) out[k] = v; continue; }
    if (typeof d === 'number' && typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(RANGES[k][1], Math.max(RANGES[k][0], v));
  }
  return out;
}
function cleanWeek(w) {
  const d = defaultSave().week;
  if (!w || typeof w !== 'object') return d;
  return { index: int(w.index, -1, 1e6, d.index), bigShift: int(w.bigShift, 0, 6, 0), bigFrom: int(w.bigFrom, 0, 3, 0), paid: typeof w.paid === 'boolean' ? w.paid : true };
}
function cleanSummary(h) {
  if (!h || typeof h !== 'object') return null;
  const str = (v) => (typeof v === 'string' ? v.slice(0, 80) : '');
  return {
    day: str(h.day), minutesWorked: int(h.minutesWorked, 0, 720, 0), wageCents: cents(h.wageCents),
    tips: (Array.isArray(h.tips) ? h.tips : []).slice(0, 40).filter((t) => t && typeof t === 'object')
      .map((t) => ({ address: str(t.address), cents: cents(t.cents), big: t.big === true, cold: t.cold === true })),
    gasCents: cents(h.gasCents), rescueCents: cents(h.rescueCents),
    netCents: typeof h.netCents === 'number' && Number.isInteger(h.netCents) && Math.abs(h.netCents) <= CENTS_CAP ? h.netCents : 0,
    savingsCents: cents(h.savingsCents),
  };
}

/** Keep only known fields, each of the right type and range. */
export function cleanSave(o) {
  const d = defaultSave();
  return {
    v: 1,
    savingsCents: cents(o.savingsCents),
    shiftsWorked: int(o.shiftsWorked, 0, 1e6, 0),
    clockIns: int(o.clockIns, 0, 1e9, 0),
    fuel: typeof o.fuel === 'number' && Number.isFinite(o.fuel) ? Math.min(14, Math.max(0, o.fuel)) : d.fuel,
    week: cleanWeek(o.week),
    settings: cleanSettings(o.settings),
    keys: sanitizeKeys(o.keys),
    history: (Array.isArray(o.history) ? o.history : []).map(cleanSummary).filter(Boolean).slice(-10),
  };
}

/** @returns {{save:object, status:'ok'|'new'|'corrupt'|'blocked'}} */
export function loadSave(storage) {
  let raw;
  try { raw = storage.getItem(SAVE_KEY); } catch { return { save: defaultSave(), status: 'blocked' }; }
  if (raw === null || raw === undefined) return { save: defaultSave(), status: 'new' };
  let o = null;
  try { o = JSON.parse(raw); } catch { o = null; }
  if (!o || typeof o !== 'object' || Array.isArray(o) || o.v !== 1) {
    try { storage.setItem(BAD_KEY, String(raw)); } catch { /* storage full or blocked: the copy is best effort */ }
    // Keep what can still be trusted: the player's settings and key bindings (both are re-validated).
    const fresh = defaultSave();
    if (o && typeof o === 'object' && !Array.isArray(o)) { fresh.settings = cleanSettings(o.settings); fresh.keys = sanitizeKeys(o.keys); }
    return { save: fresh, status: 'corrupt' };
  }
  return { save: cleanSave(o), status: 'ok' };
}

/** @returns {boolean} false when storage throws (blocked, private window, full) */
export function persist(storage, save) {
  try { storage.setItem(SAVE_KEY, JSON.stringify(save)); return true; } catch { return false; }
}
