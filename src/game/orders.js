// Tickets: what the person who took the call wrote down.
import { dist } from '../map/project.js';

export const MENU = {
  smallCheese: { name: 'Small cheese', cents: 650 },
  largeCheese: { name: 'Large cheese', cents: 895 },
  topping: { name: 'topping', cents: 125 },
  grinder: { name: 'Grinder', cents: 475 },
  knots: { name: 'Garlic knots', cents: 250 },
  soda: { name: '2 liter soda', cents: 179 },
};
export const TOPPINGS = ['pepperoni', 'sausage', 'mushroom', 'onion', 'peppers', 'extra cheese', 'meatball', 'olives'];
export const GRINDERS = ['Meatball grinder', 'Italian grinder', 'Chicken parm grinder', 'Turkey grinder'];
export const MIN_DIST = 150;

export const nextOrderDelay = (rng) => rng.int(10, 20);

function pizza(rng) {
  const large = rng.next() < 0.6;
  const base = large ? MENU.largeCheese : MENU.smallCheese;
  const n = rng.pick([0, 0, 1, 1, 1, 2]);
  const tops = [];
  while (tops.length < n) { const t = rng.pick(TOPPINGS); if (!tops.includes(t)) tops.push(t); }
  const size = large ? 'Large' : 'Small';
  return { name: tops.length ? `${size}, ${tops.join(' and ')}` : base.name, cents: base.cents + tops.length * MENU.topping.cents };
}

/**
 * A new ticket for a house at least 150 m from the shop, not already waiting or carried.
 * @returns {{id:string, address:object, items:{name:string, cents:number}[], totalCents:number, crossStreet:string|null, createdMin:number}|null}
 */
const reachCache = new WeakMap();
/**
 * Addresses whose road connects to Main Street by road. Union-find over each road's real node ids (ids > 0 are
 * shared OSM nodes; negative ids are synthetic). Computed once per map. If the map has no Main Street, all addresses.
 */
export function reachableAddresses(map) {
  if (reachCache.has(map)) return reachCache.get(map);
  const parent = new Map();
  const find = (x) => { let r = x; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(x) !== r) { const n = parent.get(x); parent.set(x, r); x = n; } return r; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  const anchor = new Map(); // road id -> a node of it
  for (const r of map.roads) {
    let first = null;
    for (const n of r.nodeIds || []) {
      if (!(n > 0)) continue;
      if (!parent.has(n)) parent.set(n, n);
      if (first === null) first = n; else union(first, n);
    }
    if (first !== null) anchor.set(String(r.id), first);
  }
  const main = map.roads.find((r) => r.name && r.name.toLowerCase() === 'main street' && anchor.has(String(r.id)));
  let out = map.addresses;
  if (main) {
    const root = find(anchor.get(String(main.id)));
    out = map.addresses.filter((a) => anchor.has(String(a.roadId)) && find(anchor.get(String(a.roadId))) === root);
  }
  reachCache.set(map, out);
  return out;
}

export function makeTicket(rng, map, graph, { excludeIds = [], nowMin = 960 } = {}) {
  const ex = new Set(excludeIds);
  const r = map.restaurant;
  const pool = reachableAddresses(map).filter((a) => !ex.has(a.id) && dist(a.x, a.z, r.x, r.z) >= MIN_DIST);
  if (!pool.length) return null;
  const address = rng.pick(pool);
  const items = [pizza(rng)];
  const extras = rng.int(0, 2);
  for (let i = 0; i < extras; i++) {
    const k = rng.next();
    if (k < 0.35) items.push(pizza(rng));
    else if (k < 0.6) items.push({ name: rng.pick(GRINDERS), cents: MENU.grinder.cents });
    else if (k < 0.8) items.push({ ...MENU.knots });
    else items.push({ ...MENU.soda });
  }
  const crossStreet = rng.next() < 0.5 && graph ? graph.crossStreet(address) : null;
  return {
    id: `${Math.floor(nowMin)}-${address.id}`,
    address, items,
    totalCents: items.reduce((s, i) => s + i.cents, 0),
    crossStreet, createdMin: nowMin,
  };
}
