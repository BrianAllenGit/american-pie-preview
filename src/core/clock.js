// Game clock. Minutes since midnight; a shift runs 4:00 PM to 9:00 PM; 1 game hour is 6 real minutes.
export const SHIFT_START = 960;
export const SHIFT_END = 1260;
export const WAGE_CAP = 1290;
// Open shift clock (a setting): there is no closing time, so SHIFT_END and WAGE_CAP do not apply.
// Pay keeps the same hourly rate until 12 game hours after clock-in (4:00 AM, 72 real minutes), then stops.
// Why a long limit and not "same rate forever": the wage is small next to tips, so a high limit costs nothing,
// but a hard stop still means that leaving the game running unattended cannot grow savings without bound.
// 12 hours is far past any relaxed session, so the player never feels the cap in normal play.
export const OPEN_WAGE_MAX_MIN = 720;
export const GAME_MIN_PER_SEC = 1 / 6;
export const DARK_AT = 1080;

export const advance = (min, realSec) => min + (Number.isFinite(realSec) && realSec > 0 ? realSec : 0) * GAME_MIN_PER_SEC;

export function label(min) {
  const m = Math.floor(min);
  const h24 = Math.floor(m / 60) % 24, mm = m % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
}

export const isDark = (min) => min >= DARK_AT;

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Shift 0 is Monday, October 4, 2004; one day per shift. */
export function dayLabel(shiftIndex) {
  const d = new Date(Date.UTC(2004, 9, 4 + Math.max(0, Math.floor(shiftIndex) || 0)));
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}
