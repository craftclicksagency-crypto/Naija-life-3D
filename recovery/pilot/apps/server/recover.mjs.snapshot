import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const [, , backup] = process.argv;
if (!process.env.DATABASE_URL || !backup) throw new Error('Usage: DATABASE_URL=... node recover.mjs <backup.dump>');
const execFileAsync = promisify(execFile);
await execFileAsync(process.env.PG_RESTORE_BIN ?? 'pg_restore', ['--clean', '--if-exists', '--no-owner', '--dbname', process.env.DATABASE_URL, backup], { maxBuffer: 1024 * 1024 });
console.log(`PostgreSQL backup restored from ${backup}`);
