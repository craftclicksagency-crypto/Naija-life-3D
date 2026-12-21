import type { TrafficCar } from './trafficCore';

// Only generated traffic agents belong to this lifecycle. Other placement
// registries (including parked cars and services) never grant removal rights.
export function ambientAgent(key:string, kind:string | undefined, drivable:boolean | undefined, occupied?:string) {
  return /^traffic_[0-9]+$/.test(key) && kind === 'road' && drivable === false && occupied !== key;
}

export function finishedLane(car:TrafficCar) {
  const front = car.s + car.spec.length / 2;
  return car.reason === 'end' && car.v < 0.1 && car.cum[car.cum.length-1] - front < 1;
}
