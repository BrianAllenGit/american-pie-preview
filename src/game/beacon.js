// Where the sky beacon points, and the words for it. Pure, so it is tested without a browser.
// x east, z south (north is minus z), same as the rest of the game.
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** Compass word for the direction from (fx, fz) to (tx, tz). */
export function bearingWord(fx, fz, tx, tz) {
  const a = Math.atan2(tx - fx, -(tz - fz)); // 0 = north, clockwise
  return DIRS[Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8];
}

/**
 * The beacon sits over the restaurant when no pizzas are carried, otherwise over the nearest carried order (straight line from
 * the car), so it hands on to the next house as each is delivered.
 * @returns {{kind:'restaurant'|'delivery', x:number, z:number, label:string, dist:number, dir:string}}
 */
export function beaconTarget(car, carried, restaurant, name) {
  let best = null;
  for (const o of carried || []) {
    const a = o.address;
    const d = Math.hypot(a.x - car.x, a.z - car.z);
    if (!best || d < best.dist) best = { kind: 'delivery', x: a.x, z: a.z, label: `${a.number || ''} ${a.street || ''}`.trim() || 'next delivery', dist: d };
  }
  if (!best) best = { kind: 'restaurant', x: restaurant.x, z: restaurant.z, label: name, dist: Math.hypot(restaurant.x - car.x, restaurant.z - car.z) };
  return { ...best, dir: bearingWord(car.x, car.z, best.x, best.z) };
}

/** Screen reader text, e.g. "Beacon: American Pie, north-east, 640 metres". */
export function beaconCaption(t) {
  if (t.dist < 50) return `Beacon: ${t.label}, here`;
  return `Beacon: ${t.label}, ${t.dir}, ${Math.round(t.dist / 10) * 10} metres`;
}

/**
 * The beacon for someone on foot outside. Near a house you hold an order for (60 m), it stays on that house, so you can walk to
 * the porch. Carrying orders anywhere else, it points to the car. With nothing carried it points to the counter (the shop door)
 * when tickets are waiting, else to whichever of the counter and the car is nearer.
 * @param {{x:number,z:number}} me @param {{x:number,z:number}} car @param {{x:number,z:number}} door @param carried tickets @param waiting how many tickets are on the spike
 * @returns {{kind:'delivery'|'car'|'counter', x:number, z:number, label:string, dist:number, dir:string}}
 */
export function footBeaconTarget(me, car, door, carried, name, waiting = 0) {
  const dist = (p) => Math.hypot(p.x - me.x, p.z - me.z);
  let best = null;
  for (const o of carried || []) {
    const a = o.address, d = Math.hypot(a.x - me.x, a.z - me.z);
    if (!best || d < best.dist) best = { kind: 'delivery', x: a.x, z: a.z, label: `${a.number || ''} ${a.street || ''}`.trim() || 'next delivery', dist: d };
  }
  let t;
  if (best && best.dist <= 60) t = best;
  else if (best || (!waiting && dist(car) < dist(door))) t = { kind: 'car', x: car.x, z: car.z, label: 'your car', dist: dist(car) };
  else t = { kind: 'counter', x: door.x, z: door.z, label: `the counter at ${name}`, dist: dist(door) };
  return { ...t, dir: bearingWord(me.x, me.z, t.x, t.z) };
}
