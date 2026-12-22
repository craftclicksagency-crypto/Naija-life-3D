/**
 * Shows or changes one of the economy's limits (apps/server/game/rules.mjs) on a running server, with the reason kept.
 *
 *   DATABASE_URL=... node tools/reconcile/set-economy-rule.mjs                       every rule and its value
 *   DATABASE_URL=... node tools/reconcile/set-economy-rule.mjs parcel.per_day 6 --reason "..."
 */
import { RULES, allRules, setRule } from '../../apps/server/game/rules.mjs';
import { argOf, run, withDatabase } from './operator.mjs';

run(import.meta.url, async (argv) => withDatabase(async (db) => {
  if (!argv.length) {
    const now = await allRules(db);
    return Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, { value: now[k], default: r.value, about: r.about }]));
  }
  return db.transaction((tx) => setRule(tx, argv[0], Number(argv[1]), argOf(argv, '--reason')));
}));
