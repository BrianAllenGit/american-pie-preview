// Money, in integer cents everywhere.
export const WAGE_CENTS_PER_HOUR = 700;
export const GAS_CENTS_PER_GAL = 119;
export const BIG_TIP_CENTS = 2000;
export const TIP_BANDS = [
  { p: 0.20, lo: 0, hi: 0 },
  { p: 0.30, lo: 25, hi: 99 },
  { p: 0.35, lo: 100, hi: 199 },
  { p: 0.10, lo: 200, hi: 200 },
  { p: 0.05, lo: 300, hi: 500 },
];
// Inside a band, people round to the bigger coin: weights per quarter value. Even weights give a $1.03 mean;
// these keep the table's band shares and its $1.11 mean (see the plan's margin notes).
const NINTH = 1 / 9;
const IN_BAND = [
  [[0, 1]],
  [[25, 0.15], [50, 0.30], [75, 0.55]],
  [[100, 0.20], [125, 0.10], [150, 0.30], [175, 0.40]],
  [[200, 1]],
  [300, 325, 350, 375, 400, 425, 450, 475, 500].map((c) => [c, NINTH]),
];

export const wageCents = (minutesWorked) => Math.round((Math.max(0, minutesWorked) * WAGE_CENTS_PER_HOUR) / 60);
export const gasCents = (gallons) => Math.round(Math.max(0, gallons) * GAS_CENTS_PER_GAL);

export function rollBand(rng) {
  let u = rng.next();
  for (let i = 0; i < TIP_BANDS.length; i++) { u -= TIP_BANDS[i].p; if (u < 0) return i; }
  return TIP_BANDS.length - 1;
}
export function bandOf(cents) {
  for (let i = TIP_BANDS.length - 1; i >= 0; i--) if (cents >= TIP_BANDS[i].lo) return i;
  return 0;
}
/** A tip in quarters. A cold pizza drops one band, never below the $0 band. */
export function rollTip(rng, { cold = false } = {}) {
  let band = rollBand(rng);
  if (cold) band = Math.max(0, band - 1);
  const opts = IN_BAND[band];
  let u = rng.next();
  for (const [c, w] of opts) { u -= w; if (u < 0) return c; }
  return opts[opts.length - 1][0];
}

/** One $20 tip per block of 7 shifts: on shift bigShift, at or after delivery bigFrom. */
export function planWeek(rng, weekIndex) {
  return { index: weekIndex, bigShift: rng.int(0, 6), bigFrom: rng.int(0, 3), paid: false };
}
/** Due on the first delivery at or after bigFrom on bigShift, or on any later shift that week if not yet paid. */
export function bigTipDue(week, shiftInWeek, deliveryIndex) {
  if (!week || week.paid) return false;
  if (shiftInWeek === week.bigShift) return deliveryIndex >= week.bigFrom;
  return shiftInWeek > week.bigShift;
}

const COMMA_EVERY_3 = /\B(?=(\d{3})+(?!\d))/g;
export function formatCents(c) {
  const n = Math.round(Number(c) || 0);
  const abs = Math.abs(n);
  const dollars = String(Math.floor(abs / 100)).replace(COMMA_EVERY_3, ',');
  return `${n < 0 ? '-' : ''}$${dollars}.${String(abs % 100).padStart(2, '0')}`;
}
