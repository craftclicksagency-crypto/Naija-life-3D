/**
 * Getting into and out of a car, as the player sees it (pure timing; tests/geo/boarding.test.ts).
 *
 * The approved cars have no separate door meshes (their models are one body plus wheels and a steering wheel),
 * so no door opens: a door animation would be invented. Instead, a short aligned transition:
 *  - in (0.9 s): the standing character turns to the door where they stand, then fades out there while the
 *    seated character fades in on the seat inside (the closed door is never walked through);
 *  - out (0.7 s): the seated character fades out while the standing one fades in on the pavement beside the
 *    car, at the safe exit spot (vehicleOccupancy.exit).
 * A ride-hailing car does not move off until boarding is over (gameplay/taxiDriver.ts).
 */
export const BOARD_MS = 900;
export const EXIT_MS = 700;

export interface BoardingTransition {
  kind: 'enter' | 'exit';
  at: number;
  /** The car (placement key) and seat. */
  key: string;
  seat: string;
  /** Where the player stood (entering) and the direction they face: toward the car. */
  from?: { x: number; y: number; z: number; yaw: number };
}
let t: BoardingTransition | null = null;
const ramp = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

export const boarding = {
  start(kind: BoardingTransition['kind'], key: string, seat: string, from?: BoardingTransition['from'], now = performance.now()) { t = { kind, at: now, key, seat, from }; },
  get: () => t,
  clear() { t = null; },
  /** 0..1 through the current transition (1 when there is none). */
  progress(now = performance.now()) { if (!t) return 1; return Math.min(1, (now - t.at) / (t.kind === 'enter' ? BOARD_MS : EXIT_MS)); },
  /** Is a transition still playing? */
  active(now = performance.now()) { return !!t && boarding.progress(now) < 1; },
  entering(now = performance.now()) { return !!t && t.kind === 'enter' && boarding.progress(now) < 1; },
  exiting(now = performance.now()) { return !!t && t.kind === 'exit' && boarding.progress(now) < 1; },
  /** Opacity of the player seated in car `key` (seat): fades in late while entering, out early while leaving. */
  seatedOpacity(key: string, now = performance.now()) {
    if (!t || t.key !== key) return 1;
    const f = boarding.progress(now);
    return t.kind === 'enter' ? ramp(f, 0.45, 1) : 1 - ramp(f, 0, 0.45);
  },
  /** Opacity of the standing player: fades out at the door while entering, in beside the car while leaving. */
  standingOpacity(now = performance.now()) {
    if (!t) return 1;
    const f = boarding.progress(now);
    return t.kind === 'enter' ? 1 - ramp(f, 0.3, 0.6) : ramp(f, 0.35, 1);
  },
};
