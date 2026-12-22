import { mkdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { databaseBackupPath } from './db.mjs';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for backups.');
const execFileAsync = promisify(execFile);
const directory = databaseBackupPath();
await mkdir(directory, { recursive: true });
const output = `${directory}/naija-life-${new Date().toISOString().replaceAll(':', '-')}.dump`;
await execFileAsync(process.env.PG_DUMP_BIN ?? 'pg_dump', ['--format=custom', '--file', output, process.env.DATABASE_URL], { maxBuffer: 1024 * 1024 });
console.log(`PostgreSQL backup written to ${output}`);
