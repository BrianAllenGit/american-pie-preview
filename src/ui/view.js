// Pure view models: plain strings for menus and the HUD. Callers put them in the page with textContent only.
import { formatCents } from '../game/economy.js';
import { label } from '../core/clock.js';

export const GOAL_CENTS = 500000;
export const GOAL_LABEL = 'Saving for: GPS unit, $5,000';

/** What the person who took the call wrote on the ticket. */
export function ticketLines(t) {
  const lines = [`${t.address.number} ${t.address.street}`];
  if (t.crossStreet) lines.push(`off ${t.crossStreet}`);
  for (const i of t.items) lines.push(`${i.name}  ${formatCents(i.cents)}`);
  lines.push(`Total ${formatCents(t.totalCents)}   called ${label(t.createdMin)}`);
  return lines;
}

/** One short line per carried ticket for the dash clip (always visible while driving). */
export const ticketShort = (t) => `${t.address.number} ${t.address.street}${t.crossStreet ? ` (off ${t.crossStreet})` : ''}`;

const hm = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
export function summaryRows(s) {
  const rows = [
    { label: 'Day', value: s.day },
    { label: 'Time worked', value: `${hm(s.minutesWorked)} hours` },
    { label: 'Wage at $7.00 an hour', value: formatCents(s.wageCents) },
  ];
  if (!s.tips.length) rows.push({ label: 'Tips', value: 'none tonight' });
  for (const t of s.tips) rows.push({ label: `Tip, ${t.address}${t.cold ? ' (cold)' : ''}`, value: formatCents(t.cents), big: t.big });
  if (s.gasCents) rows.push({ label: 'Gas', value: `-${formatCents(s.gasCents)}` });
  if (s.rescueCents) rows.push({ label: 'Gas can from the shop', value: `-${formatCents(s.rescueCents)}` });
  rows.push({ label: 'Tonight', value: formatCents(s.netCents) }, { label: 'Saved in the jar', value: formatCents(s.savingsCents) });
  return rows;
}

export function goalProgress(savingsCents) {
  const pct = Math.max(0, Math.min(100, (savingsCents / GOAL_CENTS) * 100));
  return { pct, label: GOAL_LABEL };
}
