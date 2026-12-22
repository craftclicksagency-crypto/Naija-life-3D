// Crusher's trafficLifecycle.ts (recovery/db/apps/client/src/gameplay/trafficLifecycle.ts.snapshot), which never reached
// the live client: the same two rules, as plain JavaScript for the server taxi.

// Only generated traffic agents belong to this lifecycle. Other placement
// registries (including parked cars and services) never grant removal rights.
export function ambientAgent(key, kind, drivable, occupied) {
  return /^traffic_[0-9]+$/.test(key) && kind === 'road' && drivable === false && occupied !== key;
}

export function finishedLane(car) {
  const front = car.s + car.spec.length / 2;
  return car.reason === 'end' && car.v < 0.1 && car.cum[car.cum.length-1] - front < 1;
}
