/** Estate bus route. Both turnarounds are beyond the shared lanes and pedestrian stops. */
export const BUS_KEY = 'estate_public_bus';
const southTerminal = -65;
const northTerminal = 176;
const straight = northTerminal - southTerminal;
const laneCentre = -1.35;
const laneOffset = 1.83;
const turnRadius = 7.4;
const turn = Math.PI * turnRadius;
const half = straight + turn;
export const loopLength = half * 2;

export const stops = [
  { name: 'Estate Close', distance: northTerminal - 10 },
  { name: 'Market Square', distance: half + 20 - southTerminal },
  { name: 'North Shops', distance: half + 80 - southTerminal },
  { name: 'North Gate', distance: northTerminal - 109 },
];

/** Widening and elevation of the terminal pavement, outside the walkable street. */
export const busTerminals = [
  { approach: -38, end: southTerminal - turnRadius - 7, turnAt: southTerminal, direction: -1 },
  { approach: 151, end: northTerminal + turnRadius + 7, turnAt: northTerminal, direction: 1 },
];
const smooth = (x: number) => { const t = Math.min(1, Math.max(0,x)); return t * t * (3 - 2*t); };
function terminalBlend(s: number) {
  return Math.max(smooth((-42 - s) / 22), smooth((s - 153) / 22));
}
export function terminalHeight(s: number) {
  return .27 * Math.max(smooth((-39-s) / 10), smooth((s-152) / 10));
}
export function terminalWidth(s: number) {
  return 3.8 + (turnRadius + 3.6 - 3.8) * terminalBlend(s);
}
export const terminalCentre = laneCentre;

function routePoint(distance: number) {
  const value = ((distance % loopLength) + loopLength) % loopLength;
  const northbound = value >= half;
  const d = northbound ? value - half : value;
  const direction = northbound ? 1 : -1;
  const at = northbound ? northTerminal : southTerminal;
  if (d > straight) {
    const angle = (d - straight) / turnRadius;
    return { s: at + direction * turnRadius * Math.sin(angle), u: laneCentre + direction * turnRadius * Math.cos(angle) };
  }
  const s = (northbound ? southTerminal : northTerminal) + direction * d;
  const offset = laneOffset + (turnRadius - laneOffset) * terminalBlend(s);
  return { s, u: laneCentre + direction * offset };
}

export function busPose(distance: number) {
  const point = routePoint(distance);
  const before = routePoint(distance - .15), after = routePoint(distance + .15);
  return { ...point, yaw: Math.atan2(after.u - before.u, before.s - after.s) };
}

function yawDelta(a: number, b: number) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

export function busSteer(distance: number, wheelBase: number) {
  const change = yawDelta(busPose(distance - .5).yaw, busPose(distance + .5).yaw);
  return Math.atan(wheelBase * change);
}

export function serviceStart() {
  return { distance: stops[0].distance - 29, speed: 0, next: 0, dwell: 0 };
}

export function stepService(bus: ReturnType<typeof serviceStart>, dt: number, blocked: boolean) {
  if (bus.dwell > 0) {
    bus.dwell = Math.max(0, bus.dwell - dt);
    if (!bus.dwell) bus.next = (bus.next + 1) % stops.length;
    return;
  }
  const gap = (stops[bus.next].distance - bus.distance + loopLength) % loopLength;
  const toTurn = straight - bus.distance % half;
  const speedAtTurn = 3.6;
  const approach = bus.distance % half < 25 ? 5 : 9;
  const limit = Math.min(approach, Math.sqrt(speedAtTurn ** 2 + 4 * Math.max(0, toTurn)), Math.sqrt(5 * gap));
  bus.speed = blocked ? 0 : Math.min(limit, bus.speed + dt * 2.1);
  const travel = Math.min(gap, bus.speed * dt);
  bus.distance = (bus.distance + travel) % loopLength;
  if (gap - travel < .025) {
    bus.distance = stops[bus.next].distance;
    bus.speed = 0;
    bus.dwell = 10;
  }
}

/**
 * Whether an obstacle stands in the bus's path: it must reach past the bus's nose, inside the lane
 * band. Something beside the bus's side (a passenger at the stop, a car parked next to it) does not
 * hold the bus; before 16 Dec 2026 anything beside the front half counted, and a player standing
 * against the side of the bus at a stop kept it parked indefinitely while its body blocked them.
 */
export function inBusPath(
  bus: { x: number; z: number; yaw: number; halfLength: number; speed: number },
  x: number, z: number, length: number, width: number, yaw: number,
) {
  const dx = Math.sin(bus.yaw), dz = Math.cos(bus.yaw);
  const along = (x - bus.x) * dx + (z - bus.z) * dz;
  const across = Math.abs((x - bus.x) * dz - (z - bus.z) * dx);
  const relative = yaw - bus.yaw;
  const halfLength = (Math.abs(Math.cos(relative)) * length + Math.abs(Math.sin(relative)) * width) / 2;
  const halfWidth = (Math.abs(Math.sin(relative)) * length + Math.abs(Math.cos(relative)) * width) / 2;
  return along + halfLength > bus.halfLength && along < bus.halfLength + 0.45 + halfLength + bus.speed * .65 && across < 1.38 + halfWidth;
}
