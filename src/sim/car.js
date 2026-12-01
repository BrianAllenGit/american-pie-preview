// The car: a flat 2D bicycle model for an old 1984 sedan with a 3-speed automatic. Pure; no DOM, no three.
// Feel notes: pedals ramp in (no keyboard jolt), steering is speed-sensitive and rate-limited, the tires cap
// lateral grip so full lock at speed is a gentle arc, upshifts give a short torque dip you feel in the head sway.

/**
 * @typedef {{x:number, z:number, heading:number, speed:number, steer:number, gear:'D'|'R', rpm:number, fuel:number, odometer:number, cruise:number|null,
 *   pedal:number, brakePedal:number, brakeHold:number, shiftT:number, auto:1|2|3, accel:number, yawRate:number, latAccel:number}} CarState
 * @typedef {{throttle:number, brake:number, steer:number, cruiseToggle:boolean}} CarInput
 */

export const CAR = {
  wheelbase: 2.7,
  topSpeed: 26.8, // 60 mph
  grassTop: 6.7, // 15 mph
  reverseTop: 4,
  brakeDecel: 6.5,
  maxSteerLow: 0.55,
  maxSteerHigh: 0.12,
  steerRate: 2.2, // rad/s at a standstill
  mpg: 15,
  idleGalPerSec: 0.3 / 360,
  tank: 14,
  // Feel constants (builder's, see the plan's margin notes for the final values)
  driveAccel: 2.8, // m/s^2 at full pedal from rest, first gear
  gearMult: [0, 1.0, 0.84, 0.78],
  upshift: [0, 7, 15], // m/s, 3-speed shift points
  downshift: [0, 6, 13.5],
  shiftDip: 0.28, // s of reduced torque after an upshift
  rolling: 0.22, // m/s^2
  airDrag: 0.0003, // per m of speed^2
  gripLat: 6.0, // m/s^2, soft old tires
  pedalUp: 2.6, pedalDown: 5, // pedal travel per second
  steerCenter: 1.6, // self-centering is faster than turning in
  steerRampLow: 0.25, // s to reach full lock when parking
  steerRampHigh: 0.55, // s to reach the grip-limited lock at top speed (keyboard taps stay gentle)
  gripSteerMargin: 1.15, // lock goes a little past the grip limit, so full lock is a soft understeer
  idleRpm: 750,
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** Largest front-wheel angle at this speed: generous when parking, a few degrees on the highway. */
export function maxSteerAt(speed) {
  const u = clamp(Math.abs(speed) / CAR.topSpeed, 0, 1);
  return CAR.maxSteerHigh + (CAR.maxSteerLow - CAR.maxSteerHigh) * (1 - u) * (1 - u);
}

/** The lock the steering actually uses: the plan's speed curve, but never far past what the tires can hold. */
export function steerLockAt(speed) {
  const v = Math.abs(speed);
  const grip = v > 0.5 ? Math.atan((CAR.gripLat * CAR.wheelbase) / (v * v)) * CAR.gripSteerMargin : Infinity;
  return Math.min(maxSteerAt(v), grip);
}

export function newCar(x, z, heading, fuel) {
  return {
    x: num(x), z: num(z), heading: num(heading), speed: 0, steer: 0, gear: 'D', rpm: CAR.idleRpm,
    fuel: clamp(num(fuel), 0, CAR.tank), odometer: 0, cruise: null,
    pedal: 0, brakePedal: 0, brakeHold: 0, shiftT: 0, auto: 1, accel: 0, yawRate: 0, latAccel: 0,
  };
}

/** Engine speed for the sound: a 3-speed automatic with a loose torque converter. */
export function rpmFor(state) {
  const v = Math.abs(num(state.speed));
  const g = state.gear === 'R' ? 1 : state.auto || 1;
  const k = [0, 420, 230, 135][g];
  const slip = num(state.pedal) * 900 * Math.max(0, 1 - v / 6);
  return clamp(CAR.idleRpm + v * k + slip, CAR.idleRpm, 5200);
}

/**
 * One step. dt is clamped to [0, 0.1], so a long frame never teleports the car.
 * @param {CarState} s @param {CarInput} input @param {number} dt @param {'road'|'grass'} surface
 * @returns {CarState}
 */
export function stepCar(s, input, dt, surface = 'road') {
  dt = clamp(num(dt), 0, 0.1);
  const n = { ...s };
  if (dt === 0) return n;
  const thr = clamp(num(input && input.throttle), 0, 1);
  const brk = clamp(num(input && input.brake), 0, 1);
  const steerIn = clamp(num(input && input.steer), -1, 1);
  const hasFuel = n.fuel > 0;

  // Cruise: latch above 4 m/s in drive, clear on brake.
  if (input && input.cruiseToggle) n.cruise = n.cruise === null && n.gear === 'D' && n.speed > 4 ? n.speed : null;
  if (brk > 0.05) n.cruise = null;

  // Gear: hold brake at a standstill to engage reverse; press gas at a standstill in reverse to go back to drive.
  const still = Math.abs(n.speed) < 0.3;
  if (n.gear === 'D') {
    n.brakeHold = still && brk > 0.5 ? n.brakeHold + dt : 0;
    if (n.brakeHold >= 0.35 && thr < 0.1) { n.gear = 'R'; n.brakeHold = 0; n.speed = 0; n.cruise = null; }
  } else {
    n.brakeHold = 0;
    if (still && thr > 0.5 && brk < 0.1) { n.gear = 'D'; n.speed = 0; }
  }
  // In reverse the brake key drives backward and the gas key brakes.
  const drive = n.gear === 'D' ? thr : brk;
  const stop = n.gear === 'D' ? brk : thr;

  // Pedals ramp so a key press is a foot, not a switch.
  n.pedal = approach(n.pedal, hasFuel ? drive : 0, (drive > n.pedal ? CAR.pedalUp : CAR.pedalDown) * dt);
  n.brakePedal = approach(n.brakePedal, stop, (stop > n.brakePedal ? 12 : 8) * dt);

  // Automatic gearbox with hysteresis
  const v0 = Math.abs(n.speed);
  if (n.gear === 'D') {
    const prevGear = n.auto || 1;
    let g = prevGear;
    if (g < 3 && v0 > CAR.upshift[g]) g++;
    else if (g > 1 && v0 < CAR.downshift[g - 1]) g--;
    if (g > prevGear) n.shiftT = CAR.shiftDip;
    n.auto = g;
  } else n.auto = 1;
  n.shiftT = Math.max(0, n.shiftT - dt);

  // Longitudinal forces, as accelerations along the direction of travel (speed is signed: + forward in D, - in R).
  const dir = n.gear === 'D' ? 1 : -1;
  const top = n.gear === 'D' ? (surface === 'grass' ? CAR.grassTop : CAR.topSpeed) : CAR.reverseTop;
  const resist = CAR.rolling + CAR.airDrag * v0 * v0 + (surface === 'grass' ? 0.9 : 0);
  const g = n.gear === 'D' ? n.auto : 1;
  const dip = n.shiftT > 0 ? 0.55 : 1;
  const fall = Math.max(0, 1 - Math.pow(v0 / (n.gear === 'D' ? CAR.topSpeed : CAR.reverseTop), 10));
  const cap = CAR.driveAccel * CAR.gearMult[g] * dip * fall * (n.gear === 'R' ? 0.8 : 1);
  let pedal = n.pedal;
  if (n.cruise !== null && n.gear === 'D' && hasFuel && cap > 0) {
    // Feed-forward for the drag at this speed plus a gentle proportional term: holds speed without surging.
    pedal = Math.max(pedal, clamp((resist + 1.2 * (n.cruise - v0)) / cap, 0, 1));
  }
  const a = hasFuel ? pedal * cap : 0;
  let v = v0 + (a - resist) * dt;
  // Grass is soft: above its top speed it drags you down firmly but not violently.
  if (surface === 'grass' && v > CAR.grassTop) v = Math.max(CAR.grassTop, v - 5 * dt);
  // Brakes: full stop is assisted, never rolls backward.
  if (n.brakePedal > 0) v = Math.max(0, v - CAR.brakeDecel * n.brakePedal * dt);
  v = clamp(v, 0, n.gear === 'D' ? CAR.topSpeed : CAR.reverseTop);
  if (surface === 'grass' && n.gear === 'D' && v0 <= CAR.grassTop) v = Math.min(v, CAR.grassTop);
  const signed = v * dir;

  // Steering: speed-sensitive lock, rate-limited so the wheel takes a moment to wind on, self-centering.
  const lock = steerLockAt(v);
  const target = steerIn * lock;
  const ramp = CAR.steerRampLow + (CAR.steerRampHigh - CAR.steerRampLow) * clamp(v / CAR.topSpeed, 0, 1);
  const rate = Math.min(CAR.steerRate, lock / ramp);
  const centering = Math.abs(target) < Math.abs(n.steer) || Math.sign(target) !== Math.sign(n.steer);
  n.steer = clamp(approach(n.steer, target, rate * (centering ? CAR.steerCenter : 1) * dt), -lock, lock);

  // Yaw from the bicycle model, capped by tire grip so the car understeers gently instead of snapping.
  let yaw = (signed * Math.tan(n.steer)) / CAR.wheelbase;
  const maxYaw = v > 0.1 ? CAR.gripLat / v : Infinity;
  if (Math.abs(yaw) > maxYaw) {
    const over = Math.abs(yaw) / maxYaw;
    yaw = Math.sign(yaw) * maxYaw;
    v = Math.max(0, v - Math.min(1.5, (over - 1) * 0.8) * dt); // scrub a little speed when asking too much
  }
  const vFinal = v * dir;
  const vMid = (signed + vFinal) / 2;
  n.heading = s.heading + yaw * dt;
  const hMid = s.heading + yaw * dt * 0.5;
  n.x = s.x + Math.sin(hMid) * vMid * dt;
  n.z = s.z - Math.cos(hMid) * vMid * dt;
  const ds = Math.abs(vMid) * dt;
  n.odometer = s.odometer + ds;

  // Fuel: mileage while moving, idle burn when standing.
  const burn = ds / 1609.34 / CAR.mpg + CAR.idleGalPerSec * Math.max(0, 1 - v / 2) * dt;
  n.fuel = Math.max(0, s.fuel - burn);
  if (n.fuel === 0 && s.fuel > 0) { n.pedal = 0; n.cruise = null; }

  n.speed = vFinal;
  n.accel = (Math.abs(vFinal) - Math.abs(s.speed)) / dt;
  n.yawRate = yaw;
  n.latAccel = yaw * Math.abs(vFinal);
  n.rpm = approach(num(s.rpm) || CAR.idleRpm, rpmFor(n), 6000 * dt);
  return n;
}

/** mph for the speedometer */
export const mph = (speed) => Math.abs(speed) * 2.23694;
