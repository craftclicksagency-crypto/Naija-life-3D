import { spawn } from 'node:child_process';

const intervalMs = Number(process.env.BACKUP_INTERVAL_MS ?? 24 * 60 * 60 * 1000);
const run = () => {
  const child = spawn(process.execPath, ['backup.mjs'], { stdio: 'inherit', env: process.env });
  child.on('error', (error) => console.error('Scheduled backup failed:', error));
};
run();
setInterval(run, intervalMs);
console.log(`PostgreSQL backup scheduler active every ${intervalMs}ms.`);
