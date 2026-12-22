/**
 * Places that decide whether work was done (INT-02), and where the server has the player. Positions are the game's own;
 * all distances are measured in the shared Abuja frame. The position itself is the client's report, held to a car's
 * speed (position.mjs), and any jump is remembered, so work that carries something across the map cannot be teleported.
 */
import { Rejection } from './wallet.mjs';
import { toAbuja } from '../../client/src/world/link/abujaNetwork.ts';
import { streetPoint } from '../../client/src/world/streetlife/layout.ts';
import { toStreet } from '../../client/src/world/buildings/enterable.ts';
import { MAMA_CHIDI, SHOP_STATIONS } from '../../client/src/world/buildings/mamaChidi.ts';
import { PARCEL_DESK_POINT, communityCounter } from '../../client/src/world/community/communityPlan.ts';
import { MISSION_DESTINATIONS } from '../../client/src/gameplay/missionsCore.ts';
import { flagshipVenueById } from '../../client/src/world/wuse2/flagshipVenues.ts';

/** Metres added to every radius: the last report can be a second old. */
export const REPORT_SLACK_M = 5;

const estate = (s, u) => { const p = streetPoint(s, u); return { districtId: 'abuja-estate', x: p.x, z: p.z }; };
const counter = toStreet(MAMA_CHIDI, SHOP_STATIONS.counter.x, SHOP_STATIONS.counter.z);
const [cx, cz] = communityCounter();
/** Mama Chidi's counter, in the Estate and in New Dawn Community. */
export const PARCEL_COUNTERS = Object.freeze([estate(counter.s, counter.u), { districtId: 'wuse-2', x: cx, z: cz }]);
/** The plaza courier desk (demoEconomy.ts DELIVERY_JOB.dropoff) and New Dawn's parcel desk. */
export const PARCEL_DESKS = Object.freeze([estate(40, 16), { districtId: 'wuse-2', x: PARCEL_DESK_POINT.x, z: PARCEL_DESK_POINT.z }]);
export const PARCEL_RADIUS_M = 2;

const venue = (id) => { const v = flagshipVenueById(id); return { districtId: v.districtId, x: v.x, z: v.z, label: v.name }; };
export const PLACES = Object.freeze({
  ...Object.fromEntries(Object.values(MISSION_DESTINATIONS).map((d) => [d.id, { districtId: d.districtId, x: d.x, z: d.z, label: d.label }])),
  'w2-vault': venue('w2-vault'),
  'w2-towers': venue('w2-towers'),
});

const inAbuja = (p) => toAbuja(p.districtId, p.x, p.z);
export function metresBetween(a, b) {
  const [ax, az] = inAbuja(a), [bx, bz] = inAbuja(b);
  return Math.hypot(ax - bx, az - bz);
}

/** Refuses unless the player stands at one of `points`; returns their world row. */
export async function requireAt(tx, accountId, points, radius, message) {
  const { rows: [w] } = await tx.query('SELECT district, x, z, moved_at, travelled_at FROM player_worlds WHERE account_id = $1', [accountId]);
  if (!w || w.moved_at === null) throw new Rejection('position_unknown', 'Your position has not reached the server yet.');
  const me = { districtId: w.district, x: w.x, z: w.z };
  const metres = Math.min(...[points].flat().map((p) => metresBetween(me, p)));
  if (metres > radius + REPORT_SLACK_M) throw new Rejection('too_far', message, { metres: Math.round(metres) });
  return w;
}

/** Whether the player jumped across the map after `since` (a database time). */
export const travelledSince = (world, since) => world.travelled_at !== null && new Date(world.travelled_at) > new Date(since);
