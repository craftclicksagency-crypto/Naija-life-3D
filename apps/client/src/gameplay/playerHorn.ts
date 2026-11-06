import { startHorn, type HornHandle } from '../engine/audio/horn';
import { placementById } from '../world/vehicles/vehiclePlacements';
import { vehicleOccupancy } from './vehicleOccupancy';

/**
 * The player's horn: sounds while held (H, or the Horn button on touch screens), from the car they drive; at
 * most 2 s per press (engine/audio/horn.ts), and a new press only 0.25 s after the last (no machine-gun
 * spam). Passengers have no horn. The sound follows the car while it is held.
 */
const MIN_GAP_MS = 250;
let held: HornHandle | null = null;
let lastPress = -Infinity;
let presses = 0;
let raf = 0;
const KEY = 'player-horn';

function follow() {
  const occ = vehicleOccupancy.get().occupied;
  const p = occ && placementById(occ.instanceId);
  if (held?.live && p?.world) { held.move(p.world.x, p.world.y + 0.8, p.world.z); raf = requestAnimationFrame(follow); }
}

export const playerHorn = {
  /** Start the horn (true if it is the driver's car and not too soon after the last press). */
  press(now = performance.now()): boolean {
    const occ = vehicleOccupancy.get().occupied;
    if (!occ?.driver || held?.live || now - lastPress < MIN_GAP_MS) return false;
    const p = placementById(occ.instanceId);
    if (!p?.world) return false;
    lastPress = now;
    presses++;
    held = startHorn(KEY, p.world.x, p.world.y + 0.8, p.world.z);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(follow);
    return true;
  },
  release() { held?.stop(); held = null; cancelAnimationFrame(raf); },
  /** Tests: presses accepted so far, and whether it sounds now (false where no audio can play). */
  state: () => ({ presses, sounding: !!held?.live }),
};

if (import.meta.env?.DEV) (window as unknown as { __playerHorn: unknown }).__playerHorn = playerHorn;
