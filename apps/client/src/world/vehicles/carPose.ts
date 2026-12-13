/**
 * How a car sits on the ground (pure; tests/geo/car-pose.test.ts): from the ground under its four tyres,
 * not one point under its middle. The body takes the plane through the four contacts (its height is their
 * mean, its pitch from front against rear, its roll from left against right), eased like a stiff suspension
 * so a kerb or a step in the terrain lifts it over a few frames instead of in one jump.
 *
 * Before (one sample under the centre, no tilt): on slopes one axle floated and the other sank (measured up
 * to 26 cm above and 18 cm into the ground), and the body jumped up to 13 cm in one frame where its centre
 * crossed a kerb line (tests/perf/vehicle-diag.spec.ts).
 */
export interface WheelContact { x: number; z: number } // model-local hub position (x left, z forward)
export interface CarPose { y: number; pitch: number; roll: number }

/** Suspension response (1/s): tight ground tracking while smoothing kerb steps. */
export const SETTLE_RATE = 28;
/** Slight tyre-squish bias (8 mm) so tyres stay planted on convex road crowns. */
const TYRE_SQUISH_M = 0.008;
/** A larger change than this is a placement (teleport), taken at once. */
export const SNAP_M = 0.6;
const MAX_TILT = 0.35; // rad: never more (a wheel over a drop the ground sampler cannot see)

/** The pose the ground asks for: ground height under each wheel at the car's position and heading. */
export function groundPose(x: number, z: number, yaw: number, wheels: WheelContact[], ground: (x: number, z: number) => number, fallbackY: number): CarPose {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const h = wheels.map((w) => {
    // model-local → world for a car at yaw (three.js Y rotation): x' = c·x + s·z, z' = −s·x + c·z
    const g = ground(x + c * w.x + s * w.z, z - s * w.x + c * w.z);
    return Number.isFinite(g) ? g : NaN;
  });
  const ok = h.filter((v) => !Number.isNaN(v));
  if (wheels.length === 2 && ok.length === 2) {
    return { y: (h[0] + h[1]) / 2 - TYRE_SQUISH_M, roll: 0,
      pitch: Math.max(-MAX_TILT, Math.min(MAX_TILT, -Math.atan2(h[0] - h[1], wheels[0].z - wheels[1].z))) };
  }
  if (ok.length === 0 || wheels.length !== 4) { const g = ground(x, z); return { y: Number.isFinite(g) ? g : fallbackY, pitch: 0, roll: 0 }; }
  let cy = fallbackY;
  if (ok.length < 4) {
    const gc = ground(x, z);
    cy = Number.isFinite(gc) ? gc : ok.reduce((a, b) => a + b, 0) / ok.length;
  }
  const [fl, fr, rl, rr] = wheels;
  const hFL = Number.isFinite(h[0]) ? h[0] : (ok.length === 3 ? h[1] + h[2] - h[3] : cy);
  const hFR = Number.isFinite(h[1]) ? h[1] : (ok.length === 3 ? h[0] + h[3] - h[2] : cy);
  const hRL = Number.isFinite(h[2]) ? h[2] : (ok.length === 3 ? h[3] + h[0] - h[1] : cy);
  const hRR = Number.isFinite(h[3]) ? h[3] : (ok.length === 3 ? h[2] + h[1] - h[0] : cy);
  const base = (fl.z + fr.z) / 2 - (rl.z + rr.z) / 2;
  const track = (fl.x - fr.x + rl.x - rr.x) / 2;
  // nose up is a negative rotation about +X (three.js), left side up a positive rotation about +Z
  const pitch = -Math.atan2((hFL + hFR) / 2 - (hRL + hRR) / 2, Math.max(0.5, base));
  const roll = Math.atan2((hFL + hRL) / 2 - (hFR + hRR) / 2, Math.max(0.5, track));
  const clamp = (a: number) => { const v = Math.max(-MAX_TILT, Math.min(MAX_TILT, a)); return Math.abs(v) < 1e-12 ? 0 : v; };
  return { y: (hFL + hFR + hRL + hRR) / 4 - TYRE_SQUISH_M, pitch: clamp(pitch), roll: clamp(roll) };
}

/** Ease the current pose toward the ground's (suspension), or snap to it after a placement. Mutates `cur`. */
export function settle(cur: CarPose, want: CarPose, dt: number): CarPose {
  if (!Number.isFinite(cur.y) || Math.abs(want.y - cur.y) > SNAP_M) { cur.y = want.y; cur.pitch = want.pitch; cur.roll = want.roll; return cur; }
  const k = 1 - Math.exp(-SETTLE_RATE * Math.max(0, Math.min(dt, 0.25)));
  cur.y += (want.y - cur.y) * k;
  cur.pitch += (want.pitch - cur.pitch) * k;
  cur.roll += (want.roll - cur.roll) * k;
  return cur;
}
