// Where a new shift starts: the player's car parked in the American Pie lot, out front of the shop door, nose to the road.
// Pure, so it is tested without a browser. x east, z south, heading 0 faces north (-z), like the rest of the game.
const CLEAR = 2.5; // metres between the car's centre and the road's edge, so it is parked in the lot and not in Main Street

/**
 * @param {{x:number,z:number,nx:number,nz:number}} door the shop door and its outward unit normal (world.shopDoor)
 * @param {{nearestRoadPoint:Function, roadById:Function}} graph
 * @returns {{x:number, z:number, heading:number}}
 */
export function lotSpawn(door, graph) {
  let pick = null;
  for (let k = 5; k >= 2.5; k -= 0.5) {
    const x = door.x + door.nx * k, z = door.z + door.nz * k;
    const n = graph.nearestRoadPoint(x, z);
    const half = n ? (graph.roadById(n.roadId) || { width: 6 }).width / 2 : 0;
    if (!n || n.dist >= half + CLEAR) { pick = { x, z, n }; break; }
    if (!pick) pick = { x, z, n };
  }
  const n = pick.n;
  const heading = n ? Math.atan2(n.x - pick.x, -(n.z - pick.z)) : Math.atan2(door.nx, -door.nz);
  return { x: pick.x, z: pick.z, heading };
}
