import type { TileGrey, TileIndexEntry, TileRoads } from './tileData';

type Files = { grey: TileGrey; roads: TileRoads };
let worker: Worker | null = null, n = 0;
const waiting = new Map<number, { ok: (f: Files) => void; no: (e: Error) => void }>();
/** The tile's files, read in the tile worker (kept for the next tile). */
export function readTile(entry: TileIndexEntry): Promise<Files> {
  if (!worker) {
    const w = (worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<{ id: number; error?: string } & Files>) => {
      const p = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.error) p?.no(new Error(e.data.error)); else p?.ok({ grey: e.data.grey, roads: e.data.roads });
    };
    w.onerror = (e) => { worker = null; w.terminate(); for (const p of waiting.values()) p.no(new Error('tile worker: ' + (e.message || 'failed'))); waiting.clear(); };
  }
  const id = ++n;
  return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker!.postMessage({ id, entry }); });
}
