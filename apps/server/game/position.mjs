/**
 * Where the player stands, as the server holds it (player_worlds), for the taxi's pickup and door checks (roadmap M3;
 * docs/TAXI_SERVER_M3.md). From Crusher's acceptMovement (recovery/db/apps/server/server.mjs), on the live tables.
 *
 *   POST /api/game/position  { districtId: 'abuja-estate' | 'wuse-2', x, z, yaw?, jump? }
 *
 *  - a move is accepted if it is no faster than a car (30 m/s, measured on the database clock, at most 10 s counted)
 *    and no longer than 60 m; otherwise 409 movement_rejected, with the last accepted position;
 *  - distances are measured in the shared Abuja frame, so walking through the estate gate is one continuous move;
 *  - the first report after signup places the player. A `jump` (loading a save, the map's travel) is accepted while no
 *    taxi ride is active: until fast travel itself runs on the server, a jump is the client's word, and is recorded
 *    as such (the reply says jumped);
 *  - map travel (a jump) is remembered (travelled_at), so a parcel or a mission step is not paid across it;
 *  - while a paid ride is under way the server carries the player, and reports are refused (409 ride_active).
 * The walking limit (7 m/s in Crusher's server) needs the player's own cars on the server; until then every move gets
 * the car's limit.
 */
import { RequestError } from '../accounts.mjs';
import { toAbuja } from '../../client/src/world/link/abujaNetwork.ts';

export const DRIVE_MPS = 30;
export const GRACE_M = 1.5;
export const TELEPORT_M = 60;
export const RELOAD_M = 25;
const DISTRICTS = ['abuja-estate', 'wuse-2'];
const KEYS = ['districtId', 'x', 'z', 'yaw', 'jump'];

function refused(status, code, message, accepted) {
  const error = new RequestError(status, message);
  error.body = { code, message, ...(accepted ? { accepted } : {}) };
  return error;
}

/** Checks the report (400) and applies it, in the caller's transaction, after the player lock. */
export async function reportPosition(tx, accountId, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((k) => !KEYS.includes(k))) {
    throw new RequestError(400, 'A position is districtId, x, z, and optionally yaw and jump.');
  }
  const { districtId, x, z, yaw, jump = false } = input;
  if (!DISTRICTS.includes(districtId)) throw new RequestError(400, 'That district is not playable.');
  if (![x, z].every((v) => Number.isFinite(v) && Math.abs(v) < 10000)) throw new RequestError(400, 'A position needs finite x and z.');
  if (yaw !== undefined && !Number.isFinite(yaw)) throw new RequestError(400, 'The heading must be a number.');
  if (typeof jump !== 'boolean') throw new RequestError(400, 'jump must be true or false.');

  const { rows: [w] } = await tx.query(`SELECT district, x, z, yaw, moved_at IS NULL AS unplaced,
      least(greatest(extract(epoch FROM clock_timestamp() - moved_at), 0.1), 10)::float8 AS elapsed,
      coalesce(reloaded_at > clock_timestamp() - interval '60 seconds', false) AS reloaded
    FROM player_worlds WHERE account_id = $1 FOR UPDATE`, [accountId]);
  if (!w) throw new RequestError(404, 'This account has no world yet.');
  const last = { districtId: w.district, x: w.x, z: w.z, yaw: w.yaw };
  const { rows: [ride] } = await tx.query(`SELECT phase FROM taxi_rides WHERE account_id = $1 AND phase IN ('dispatched','waiting','paid')`, [accountId]);
  if (ride?.phase === 'paid') throw refused(409, 'ride_active', 'You are in a taxi; the driver brings you there.', last);
  const seated = (await tx.query(`SELECT 1 FROM street_vehicles WHERE account_id = $1 AND seat IS NOT NULL
    UNION ALL SELECT 1 FROM estate_seats WHERE account_id = $1`, [accountId])).rows.length > 0;
  if (seated) throw refused(409, 'seated', 'Get out of the car first.', last);

  const jumped = w.unplaced || jump;
  if (jump && ride) throw refused(409, 'ride_active', 'Cancel your taxi before travelling.', last);
  const [ax, az] = toAbuja(w.district, w.x, w.z);
  const [bx, bz] = toAbuja(districtId, x, z);
  const moved = Math.hypot(bx - ax, bz - az);
  if (!jumped && (moved > TELEPORT_M || moved > DRIVE_MPS * w.elapsed + GRACE_M)) {
    throw refused(409, 'movement_rejected', 'That move was too far, too fast. Carry on from your last position.', last);
  }
  // a short jump, at most once a minute, is a reload where the player stood; anything else is travel, and paid work that
  // carries something from place to place does not count across it (places.mjs travelledSince)
  const reload = jumped && !w.unplaced && moved <= RELOAD_M && !w.reloaded;
  const travel = jumped && !reload;
  const heading = yaw === undefined ? w.yaw : Math.atan2(Math.sin(yaw), Math.cos(yaw));
  await tx.query(`UPDATE player_worlds SET district = $2, x = $3, z = $4, yaw = $5, moved_at = clock_timestamp(), revision = revision + 1,
      travelled_at = CASE WHEN $6 THEN clock_timestamp() ELSE travelled_at END,
      reloaded_at = CASE WHEN $7 THEN clock_timestamp() ELSE reloaded_at END
    WHERE account_id = $1`, [accountId, districtId, x, z, heading, travel, reload]);
  return { accepted: { districtId, x, z, yaw: heading }, jumped };
}
