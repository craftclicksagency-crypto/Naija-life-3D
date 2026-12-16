import { registerInteractable } from '../../gameplay/interactions';
import { playerPlacement } from '../../engine/playerPlacement';
import { streetPoint } from '../streetlife/layout';
import { ESTATE_ADDITIONS, counterSpot, roomAt, type EstateBuilding } from './estateAdditions';

/**
 * Enter and Exit for the owner's uploaded buildings, and the counter inside each shop and clinic.
 * The models have no opening door, so none is faked: Enter at the building's own front door moves
 * the player into the furnished room inside the footprint (estateAdditions.ts), Exit puts them back on
 * the pavement at that door, facing the street. Where the player is (inside a room or not) is read
 * from their position each frame (EstateBuildings), so travel or a respawn can never leave it stale.
 */

let inside: EstateBuilding | null = null;
/** Called every frame with the player's street-frame position (EstateBuildings). */
export function trackPlayer(s: number, u: number) {
  inside = roomAt(s, u);
}
export const insideBuilding = () => inside;

/** Yaw (forward = (sin, cos)) of a street-frame direction from a to b. */
function yawTo(a: { s: number; u: number }, b: { s: number; u: number }) {
  const p = streetPoint(a.s, a.u), q = streetPoint(b.s, b.u);
  return Math.atan2(q.x - p.x, q.z - p.z);
}

function place(at: { s: number; u: number }, y: number, yaw: number) {
  const p = streetPoint(at.s, at.u, y);
  playerPlacement.requestWithCamera({ x: p.x, y: p.y, z: p.z, yaw });
}

export function enterBuilding(def: EstateBuilding) {
  // facing along the room's long side (it runs along the street), so the camera has room behind
  const along = { s: def.inside.s + 1, u: def.inside.u };
  place(def.inside, def.baseY, yawTo(def.inside, along));
  inside = def;
}
export function exitBuilding(def: EstateBuilding) {
  const street = { s: def.outside.s, u: def.outside.u + (def.side === 'left' ? 1 : -1) };
  place(def.outside, def.baseY, yawTo(def.outside, street));
  inside = null;
}

for (const def of ESTATE_ADDITIONS) {
  registerInteractable({
    id: `estate_enter_${def.id}`,
    label: () => `Enter ${def.name}`,
    icon: '🚪',
    s: def.outside.s,
    u: def.outside.u,
    radius: 2.4,
    priority: 6,
    available: () => inside === null,
    run: () => {
      enterBuilding(def);
      return { toast: { ok: true, text: `You went into ${def.name}.` } };
    },
  });
  registerInteractable({
    id: `estate_exit_${def.id}`,
    label: () => 'Exit to the street',
    icon: '🚪',
    s: def.inside.s,
    u: def.inside.u,
    radius: 2.2,
    priority: 6,
    available: () => inside?.id === def.id,
    run: () => {
      exitBuilding(def);
      return {};
    },
  });
  const spot = def.placeId ? counterSpot(def) : null;
  if (def.placeId && spot) {
    const placeId = def.placeId;
    registerInteractable({
      id: `estate_counter_${def.id}`,
      label: () => (def.use === 'health' ? 'Pharmacy counter' : 'Buy at the counter'),
      icon: def.use === 'health' ? '💊' : '🛒',
      s: spot.s,
      u: spot.u,
      radius: 1.8,
      priority: 8,
      available: () => inside?.id === def.id,
      run: () => ({ open: { kind: 'service', placeId } }),
    });
  }
}
