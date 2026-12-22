import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAccountHandler } from './accounts.mjs';

const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
const allowedOrigins = (process.env.NAIJA_ACCOUNT_ORIGINS ?? '').split(',').map(value => value.trim()).filter(Boolean);

/**
 * SQLite (accounts.mjs) unless NAIJA_ACCOUNT_STORE=postgres, which uses DATABASE_URL and the DB lane's tables
 * (accountsPostgres.mjs, docs/AUTH_PERSISTENCE_CUTOVER.md). Only one store is ever used by a running server.
 */
async function accountStore() {
  const store = process.env.NAIJA_ACCOUNT_STORE ?? 'sqlite';
  if (store === 'sqlite') {
    return createAccountHandler({
      dbPath: process.env.NAIJA_ACCOUNT_DB || fileURLToPath(new URL('../../.local/accounts.sqlite', import.meta.url)),
      allowedOrigins,
    });
  }
  if (store !== 'postgres') throw new Error('NAIJA_ACCOUNT_STORE must be sqlite or postgres.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required when NAIJA_ACCOUNT_STORE=postgres.');
  const configured = process.env.STARTER_ALLOWANCE_NAIRA;
  if (configured === undefined && process.env.NODE_ENV === 'production') throw new Error('STARTER_ALLOWANCE_NAIRA is required in production.');
  const starterAllowance = configured === undefined ? 25000 : Number(configured);
  const { createPostgresAccountHandler, pgDatabase } = await import('./accountsPostgres.mjs');
  let pg;
  try { pg = (await import('pg')).default; } catch { throw new Error('The pg package is not installed; it is needed for NAIJA_ACCOUNT_STORE=postgres.'); }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  // a dropped idle connection (database restart, network) is replaced on the next query; unhandled, it would end the server
  pool.on('error', (error) => console.error('Database connection lost', error.code ?? error.message));
  const db = pgDatabase(pool);
  const accounts = createPostgresAccountHandler({ db, allowedOrigins, starterAllowance });
  // the first day's server authority: wallet, origin, needs, the parcel job (game/actions.mjs, roadmap M1)
  const { createGameHandler } = await import('./game/actions.mjs');
  // server taxis (game/taxi, roadmap M3) only with NAIJA_TAXI=on; their driver loop runs here unless NAIJA_TAXI_WORKER=off
  // (then run several servers with it off and one with it on). Fares stay switched off outside disposable test schemas.
  const taxi = process.env.NAIJA_TAXI === 'on' ? { worker: process.env.NAIJA_TAXI_WORKER !== 'off' } : null;
  // NAIJA_RELEASE=1 for a release build: cars and Estate listings whose rights are not cleared are neither sold nor
  // brought out of the garage (game/ownership.mjs, roadmap M4)
  const release = process.env.NAIJA_RELEASE === '1';
  const game = createGameHandler({ db, allowedOrigins, taxi, release });
  return (req, res, next) => accounts(req, res, () => game(req, res, next));
}
const accountHandler = await accountStore();
const mimeTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.webm': 'video/webm',
  '.m4a': 'audio/mp4', '.woff2': 'font/woff2',
};

async function serveGame(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const root = await realpath(dist);
    const file = await realpath(resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname)));
    if (!file.startsWith(root + sep)) {
      res.writeHead(404).end();
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      res.writeHead(404).end();
      return;
    }
    const headers = {
      'Content-Type': mimeTypes[extname(file)] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'Accept-Ranges': 'bytes',
    };
    let range;
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      const start = match?.[1] ? Number(match[1]) : Math.max(0, info.size - Number(match?.[2]));
      const end = match?.[1] && match[2] ? Math.min(Number(match[2]), info.size - 1) : info.size - 1;
      if (!match || !Number.isSafeInteger(start) || start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + info.size }).end();
        return;
      }
      range = { start, end };
      headers['Content-Length'] = end - start + 1;
      headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + info.size;
    }
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') res.end();
    else createReadStream(file, range).on('error', () => res.destroy()).pipe(res);
  } catch {
    res.writeHead(404).end('Game file not found.');
  }
}

const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? '5173');
createServer((req, res) => accountHandler(req, res, () => { void serveGame(req, res); }))
  .listen(port, host, () => console.log('Naija Life is listening on ' + host + ':' + port));
