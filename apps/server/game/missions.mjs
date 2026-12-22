/**
 * Paid missions on the server (INT-02, D3): the steps and the pay are the server's. A step counts only in order, at its
 * place, and after the time the journey takes; a run is paid once, when its last step is done; each kind of work has a
 * limit per game day and a cooldown (rules.mjs). Runs inside the game action's transaction.
 *
 * What the server cannot see yet, and does not claim: whether the player is in a car, the escort convoy, and the stage
 * performance. For those steps it checks place, order and time only.
 */
import { randomUUID } from 'node:crypto';
import { RequestError } from '../accounts.mjs';
import { receipt } from './ownership.mjs';
import { PLACES, metresBetween, requireAt, travelledSince } from './places.mjs';
import { recordPaid, requireAllowance, requireCooldown, ruleOf } from './rules.mjs';
import { addStanding } from './standing.mjs';
import { Rejection, postWallet } from './wallet.mjs';
import { CUSTOM_MISSION_REWARD, MISSION_DESTINATIONS, buildObjectivesForCustomMission, seededFactionMissions } from '../../client/src/gameplay/missionsCore.ts';

/** Fastest believable travel between two steps, and the shortest time a step at one place takes. */
const TRAVEL_MPS = 30, STEP_SECONDS = 2, PERFORM_SECONDS = 10;

const steps = (objectives) => objectives.map((o) => ({ id: o.id, label: o.label, placeId: o.placeId, radius: o.radius, kind: o.kind }));
const STORY = Object.fromEntries(seededFactionMissions().map((m) => [m.id, { id: m.id, title: m.title, activity: 'mission', limit: 'mission.per_day',
  reward: m.rewardNaira, standing: { clout: m.cloutDelta, heat: m.heatDelta }, steps: steps(m.objectives) }]));

/**
 * The two landmark payouts that paid at one tap, made into work (D3). The pay and the places are the game's own; the
 * routes between them are PROVISIONAL, for the owner to change here.
 */
const CONTRACTS = {
  bullion_escort: { id: 'bullion_escort', title: 'Armored Bullion Escort', activity: 'contract:bullion_escort', limit: 'contract.per_day', reward: 18_000, standing: { clout: 45, heat: 0 },
    steps: [{ id: 'load', label: 'Sign for the bullion at the vault', placeId: 'w2-vault', radius: 14, kind: 'collect_item' },
      { id: 'escort', label: 'Escort it to Aminu Kano Crescent', placeId: 'aminu-kano', radius: 24, kind: 'reach_location' },
      { id: 'handover', label: 'Hand it over', placeId: 'aminu-kano', radius: 18, kind: 'deliver_item' }] },
  corporate_merger: { id: 'corporate_merger', title: 'Corporate Merger', activity: 'contract:corporate_merger', limit: 'contract.per_day', reward: 12_000, standing: { clout: 40, heat: 0 },
    steps: [{ id: 'papers', label: 'Collect the papers on Ajesa Street', placeId: 'ajesa-st', radius: 18, kind: 'collect_item' },
      { id: 'boardroom', label: 'Bring them to Harmattan Towers', placeId: 'w2-towers', radius: 14, kind: 'reach_location' },
      { id: 'sign', label: 'Close the deal', placeId: 'w2-towers', radius: 14, kind: 'interact_objective' }] },
};

function custom(objectiveType, target) {
  const reward = Object.hasOwn(CUSTOM_MISSION_REWARD, objectiveType) ? CUSTOM_MISSION_REWARD[objectiveType] : null;
  if (!reward || !Object.hasOwn(MISSION_DESTINATIONS, target)) return null;
  return { id: 'custom', title: 'Custom mission', activity: 'custom', limit: 'custom.per_day', reward, standing: { clout: Math.round(reward / 500), heat: 0 },
    steps: steps(buildObjectivesForCustomMission('custom', objectiveType, target)) };
}
const specOf = (missionId, objectiveType, target) => (missionId === 'custom' ? custom(objectiveType, target)
  : (Object.hasOwn(STORY, missionId) && STORY[missionId]) || (Object.hasOwn(CONTRACTS, missionId) && CONTRACTS[missionId]) || null);

const PAID = ['mission', 'custom', ...Object.values(CONTRACTS).map((c) => c.activity)];
/** This kind's limit for the day, the wait since any paid mission, and each story mission once a day. */
async function requireMission(tx, id, spec) {
  await requireAllowance(tx, id, { activity: spec.activity, limit: spec.limit });
  await requireCooldown(tx, id, PAID, 'mission.cooldown_seconds');
  if (spec.activity !== 'mission') return;
  const { rows } = await tx.query(`SELECT 1 FROM mission_runs r JOIN paid_activities p ON p.account_id = r.account_id AND p.activity = 'mission' AND p.ref = r.run_id
    WHERE r.account_id = $1 AND r.mission_id = $2 AND p.paid_at > clock_timestamp() - make_interval(secs => $3)`, [id, spec.id, await ruleOf(tx, 'gameday.seconds')]);
  if (rows.length) throw new Rejection('daily_limit', 'You have done this mission today. It is open again tomorrow.', { limit: 1 });
}
const active = async (tx, id) => (await tx.query(`SELECT * FROM mission_runs WHERE account_id = $1 AND status = 'active' FOR UPDATE`, [id])).rows[0];
const view = (run, spec) => ({ runId: run.run_id, missionId: run.mission_id, title: spec.title, reward: spec.reward, step: run.step, steps: spec.steps });

/** mission.start { missionId } or { missionId: 'custom', objectiveType, targetPlaceId } */
export async function start(tx, id, params) {
  const { missionId, objectiveType = null, targetPlaceId = null } = params;
  const spec = typeof missionId === 'string' ? specOf(missionId, objectiveType, targetPlaceId) : null;
  if (!spec) throw new Rejection('unknown_mission', 'That mission is not offered.');
  if (await active(tx, id)) throw new Rejection('mission_active', 'Finish or cancel your current mission first.');
  await requireMission(tx, id, spec);
  const { rows: [run] } = await tx.query(`INSERT INTO mission_runs(run_id, account_id, mission_id, objective_type, target_place, status)
    VALUES ($1, $2, $3, $4, $5, 'active') RETURNING *`,
  ['run_' + randomUUID(), id, missionId, missionId === 'custom' ? objectiveType : null, missionId === 'custom' ? targetPlaceId : null]);
  return view(run, spec);
}

/** mission.step { runId, step }: does the step the player stands at. The last one pays. */
export async function step(tx, id, params) {
  if (!Number.isInteger(params.step) || params.step < 0) throw new RequestError(400, 'Say which step was done.');
  const { rows: [run] } = await tx.query(`SELECT *, extract(epoch FROM clock_timestamp() - step_at)::float8 AS seconds FROM mission_runs
    WHERE run_id = $1 AND account_id = $2 FOR UPDATE`, [typeof params.runId === 'string' ? params.runId : '', id]);
  if (!run) throw new Rejection('no_such_run', 'That mission is not yours.');
  if (run.status === 'paid') throw new Rejection('already_paid', 'This mission is already paid.');
  if (run.status !== 'active') throw new Rejection('not_active', 'That mission was cancelled.');
  const spec = specOf(run.mission_id, run.objective_type, run.target_place);
  if (params.step !== run.step) throw new Rejection('wrong_step', 'Do the steps in order.', { step: run.step });
  const now = spec.steps[run.step], before = spec.steps[run.step - 1];
  const world = await requireAt(tx, id, PLACES[now.placeId], now.radius, `Go to ${PLACES[now.placeId].label}.`);
  if (before) {
    const metres = metresBetween(PLACES[before.placeId], PLACES[now.placeId]);
    // map travel between two steps is not the job; the mission can be cancelled and started again
    if (metres > 0 && travelledSince(world, run.step_at)) throw new Rejection('travelled', 'Map travel does not count on a mission. Start it again and go there yourself.');
    const least = Math.max(now.kind === 'stage_perform' ? PERFORM_SECONDS : STEP_SECONDS, (metres - before.radius - now.radius) / TRAVEL_MPS);
    if (run.seconds < least) throw new Rejection('too_soon', 'That was too quick. Carry on.', { retryAfterSeconds: Math.ceil(least - run.seconds) });
  }
  if (run.step + 1 < spec.steps.length) {
    const { rows: [next] } = await tx.query('UPDATE mission_runs SET step = step + 1, step_at = clock_timestamp() WHERE run_id = $1 RETURNING *', [run.run_id]);
    return { ...view(next, spec), status: 'active' };
  }
  await requireMission(tx, id, spec);
  const paid = await postWallet(tx, id, { id: 'tx_mission_' + run.run_id, amount: spec.reward, description: 'Mission pay: ' + spec.title, metadata: { missionId: spec.id } });
  await recordPaid(tx, id, spec.activity, run.run_id, spec.reward);
  await tx.query(`UPDATE mission_runs SET step = step + 1, step_at = clock_timestamp(), status = 'paid', transaction_id = $2 WHERE run_id = $1`, [run.run_id, paid.transactionId]);
  const receiptId = await receipt(tx, id, paid.transactionId, { kind: 'mission', missionId: spec.id, title: spec.title, amount: spec.reward });
  return { runId: run.run_id, missionId: spec.id, status: 'paid', reward: spec.reward, receiptId, standing: await addStanding(tx, id, spec.standing) };
}

/** mission.cancel: nothing is paid and nothing is charged. */
export async function cancel(tx, id) {
  const run = await active(tx, id);
  if (!run) throw new Rejection('not_active', 'You have no mission in progress.');
  await tx.query(`UPDATE mission_runs SET status = 'cancelled' WHERE run_id = $1`, [run.run_id]);
  return { runId: run.run_id, status: 'cancelled' };
}

export async function missionState(tx, id) {
  const run = await active(tx, id);
  return {
    active: run ? view(run, specOf(run.mission_id, run.objective_type, run.target_place)) : null,
    offered: [...Object.values(STORY), ...Object.values(CONTRACTS)].map((m) => ({ missionId: m.id, title: m.title, reward: m.reward, steps: m.steps.length })),
    custom: Object.entries(CUSTOM_MISSION_REWARD).map(([objectiveType, reward]) => ({ objectiveType, reward })),
    places: Object.fromEntries(Object.entries(PLACES).map(([k, p]) => [k, p.label])),
  };
}
