// The shift rules as a pure reducer. The loop turns effects into captions, sounds, fuel and saves.
import { SHIFT_START, SHIFT_END, WAGE_CAP, OPEN_WAGE_MAX_MIN, advance } from '../core/clock.js';
import { dayLabel } from '../core/clock.js';
import { wageCents, rollTip, gasCents, planWeek, bigTipDue, BIG_TIP_CENTS, GAS_CENTS_PER_GAL, formatCents } from './economy.js';
import { makeTicket, nextOrderDelay } from './orders.js';
import { COWORKER_NAME, COWORKER_LINES, CUSTOMER_LINES, WRONG_HOUSE, NIGHT_CREW, COLD } from './lines.js';

export const MAX_WAITING = 4;
export const MAX_CARRIED = 3;
export const COLD_AFTER = 60;
export const RESCUE_CENTS = 300;
export const SHORT_SHIFT_MIN = 50; // 5 real minutes

/**
 * @typedef {{day:string, minutesWorked:number, wageCents:number, tips:{address:string, cents:number, big:boolean, cold:boolean}[], gasCents:number, rescueCents:number, netCents:number, savingsCents:number}} ShiftSummary
 */

/** Seed for a shift's rng. clockIns moves on at every clock-in, so a reload mid-shift never replays the same day. */
export const shiftSeed = (save) => 1994 + (save.shiftsWorked | 0) * 7919 + (save.clockIns | 0) * 104729;

export function startShift(save, rng, { short = false, map = null, graph = null } = {}) {
  const shiftIndex = Math.max(0, save.shiftsWorked | 0);
  const weekIndex = Math.floor(shiftIndex / 7);
  const week = save.week && save.week.index === weekIndex ? { ...save.week } : planWeek(rng, weekIndex);
  // Open: no closing time (endMin Infinity, so no night crew and orders never stop). The short shift is a demo and stays timed.
  const open = !short && save.settings && save.settings.shiftClock === 'open';
  const endMin = open ? Infinity : short ? SHIFT_START + SHORT_SHIFT_MIN : SHIFT_END;
  const state = {
    clockMin: SHIFT_START, endMin, capMin: open ? SHIFT_START + OPEN_WAGE_MAX_MIN : endMin + (WAGE_CAP - SHIFT_END), short, open,
    shiftIndex, shiftInWeek: shiftIndex % 7, week,
    savingsCents: save.savingsCents, startSavingsCents: save.savingsCents,
    waiting: [], carried: [], deliveries: [], tipsCents: 0, gasCents: 0, rescueCents: 0, deliveryCount: 0,
    nextOrderAt: SHIFT_START + 10, nightCrew: false, ended: false, ticketSeq: 0,
    wagePaid: 0, counted: false, // wage already banked by a checkpoint, and whether the shift is already counted in shiftsWorked
  };
  // The dinner rush has started: two tickets are on the spike when you clock in.
  if (map) for (let i = 0; i < 2; i++) addTicket(state, rng, map, graph);
  return state;
}

function addTicket(s, rng, map, graph) {
  const exclude = [...s.waiting, ...s.carried].map((t) => t.address.id);
  const t = makeTicket(rng, map, graph, { excludeIds: exclude, nowMin: s.clockMin });
  if (t) { t.id = `${t.id}#${s.ticketSeq++}`; s.waiting.push(t); }
  return t;
}

const credit = (s, cents) => { s.savingsCents = Math.max(0, s.savingsCents + cents); };
const debit = (s, cents) => { const paid = Math.min(Math.max(0, cents), s.savingsCents); s.savingsCents -= paid; return paid; };

export function summarize(s) {
  const minutesWorked = Math.max(0, Math.round(Math.min(s.clockMin, s.capMin) - SHIFT_START));
  const wage = wageCents(minutesWorked);
  return {
    day: dayLabel(s.shiftIndex),
    minutesWorked, wageCents: wage,
    tips: s.deliveries.map((d) => ({ address: d.address, cents: d.cents, big: d.big, cold: d.cold })),
    gasCents: s.gasCents, rescueCents: s.rescueCents,
    netCents: wage + s.tipsCents - s.gasCents - s.rescueCents,
    savingsCents: s.savingsCents,
  };
}

/**
 * @param {object} state ShiftState
 * @param {{type:string}} event
 * @param {{rng, map, graph, save}} ctx
 * @returns {{state:object, effects:object[]}}
 */
export function shiftReducer(state, event, ctx) {
  const s = { ...state, waiting: [...state.waiting], carried: [...state.carried], deliveries: [...state.deliveries], week: { ...state.week } };
  const fx = [];
  const say = (text, speaker = null) => fx.push({ type: 'caption', text, speaker });
  if (s.ended && event.type !== 'tick') return { state: s, effects: fx };
  switch (event.type) {
    case 'tick': {
      if (s.ended) break;
      const before = s.clockMin;
      s.clockMin = advance(s.clockMin, event.realSec);
      while (s.clockMin < s.endMin && s.clockMin >= s.nextOrderAt) {
        if (s.waiting.length < MAX_WAITING && ctx.map) addTicket(s, ctx.rng, ctx.map, ctx.graph);
        s.nextOrderAt += nextOrderDelay(ctx.rng);
      }
      if (before < s.endMin && s.clockMin >= s.endMin && !s.nightCrew) {
        s.nightCrew = true;
        if (s.waiting.length) { s.waiting = []; say(NIGHT_CREW, COWORKER_NAME); }
        fx.push({ type: 'shiftOver' });
      }
      break;
    }
    case 'take': {
      const want = new Set(event.ids || []);
      for (const t of [...s.waiting]) {
        if (!want.has(t.id) || s.carried.length >= MAX_CARRIED) continue;
        s.waiting = s.waiting.filter((x) => x !== t);
        s.carried.push({ ...t, pickedMin: s.clockMin });
      }
      if (s.carried.length > state.carried.length) {
        say(ctx.rng ? ctx.rng.pick(COWORKER_LINES) : COWORKER_LINES[0], COWORKER_NAME);
        fx.push({ type: 'sound', name: 'register' });
      }
      break;
    }
    case 'deliver': {
      const t = s.carried.find((x) => x.address.id === event.addressId);
      if (!t) { say(WRONG_HOUSE, 'Neighbor'); break; }
      s.carried = s.carried.filter((x) => x !== t);
      const cold = s.clockMin - t.pickedMin > COLD_AFTER;
      let cents, big = false;
      if (bigTipDue(s.week, s.shiftInWeek, s.deliveryCount)) { cents = BIG_TIP_CENTS; big = true; s.week.paid = true; }
      else cents = rollTip(ctx.rng, { cold });
      credit(s, cents);
      s.tipsCents += cents;
      s.deliveryCount++;
      s.deliveries.push({ address: t.address.id, cents, big, cold, minutes: Math.round(s.clockMin - t.pickedMin) });
      say(ctx.rng ? ctx.rng.pick(CUSTOMER_LINES) : CUSTOMER_LINES[0], 'Customer');
      if (cold && !big) say(COLD, 'Customer');
      say(big ? `A twenty. "Keep it, kid." Tip: ${formatCents(cents)}` : cents ? `Tip: ${formatCents(cents)}` : 'No tip.');
      fx.push({ type: 'sound', name: 'door' }, { type: 'save' });
      break;
    }
    case 'refuel': {
      let gallons = Math.max(0, Number(event.gallons) || 0);
      if (gasCents(gallons) > s.savingsCents) gallons = Math.floor((s.savingsCents / GAS_CENTS_PER_GAL) * 100) / 100;
      if (gallons <= 0) { say('Not enough saved for gas. Call the shop if you run dry.'); break; }
      const cost = debit(s, gasCents(gallons));
      s.gasCents += cost;
      fx.push({ type: 'fuel', gallons }, { type: 'sound', name: 'ding' }, { type: 'save' });
      say(`[Pump dings] ${gallons.toFixed(1)} gallons, ${formatCents(cost)}`);
      break;
    }
    case 'rescue': {
      const cost = s.savingsCents < RESCUE_CENTS ? 0 : debit(s, RESCUE_CENTS);
      s.rescueCents += cost;
      fx.push({ type: 'fuel', gallons: 1 }, { type: 'save' });
      say(cost ? `Here's a gallon. That's ${formatCents(cost)} for the can, man.` : 'Here\'s a gallon. Don\'t worry about it.', COWORKER_NAME);
      break;
    }
    case 'checkpoint': {
      // The tab is hidden or closing: bank the wage so far (never twice) and count the shift. The shift keeps running.
      const wage = summarize(s).wageCents;
      credit(s, wage - s.wagePaid);
      s.wagePaid = wage;
      s.counted = true;
      fx.push({ type: 'save' });
      break;
    }
    case 'endEarly':
    case 'clockOut': {
      const sum = summarize(s);
      credit(s, sum.wageCents - s.wagePaid);
      s.wagePaid = sum.wageCents;
      s.counted = true;
      s.waiting = []; s.carried = [];
      s.ended = true;
      const summary = { ...sum, savingsCents: s.savingsCents };
      fx.push({ type: 'sound', name: 'register' }, { type: 'save' }, { type: 'summary', summary });
      break;
    }
    default: break;
  }
  return { state: s, effects: fx };
}

/** Fold a shift into the save: savings, week, fuel, and at the end the shift count and history. */
export function applyToSave(save, state, { fuel, summary = null } = {}) {
  const next = { ...save, savingsCents: state.savingsCents, week: { ...state.week } };
  if (state.counted) next.shiftsWorked = Math.max(next.shiftsWorked, state.shiftIndex + 1);
  if (Number.isFinite(fuel)) next.fuel = Math.max(0, Math.min(14, fuel));
  if (summary) {
    next.shiftsWorked = Math.max(save.shiftsWorked, state.shiftIndex + 1);
    next.history = [...(save.history || []), summary].slice(-10);
  }
  return next;
}
