/** Shared by the owner's command-line tools: the database from DATABASE_URL, and arguments. */
import { pathToFileURL } from 'node:url';
import { pgDatabase } from '../../apps/server/accountsPostgres.mjs';

export const isMain = (url) => !!process.argv[1] && url === pathToFileURL(process.argv[1]).href;
export const argOf = (argv, name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };

export async function withDatabase(work) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const { default: pg } = await import('pg');
  const db = pgDatabase(new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }));
  try { return await work(db); } finally { await db.close(); }
}
export function run(url, main) {
  if (!isMain(url)) return;
  main(process.argv.slice(2)).then((result) => console.log(JSON.stringify(result, null, 2)), (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
/** Ends a transaction without keeping it, and returns `value` (a dry run). */
export class DryRun extends Error { constructor(value) { super('dry run'); this.value = value; } }
export const orDry = (promise) => promise.catch((error) => { if (error instanceof DryRun) return error.value; throw error; });
