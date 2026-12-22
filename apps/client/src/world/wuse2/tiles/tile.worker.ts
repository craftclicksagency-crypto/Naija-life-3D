/**
 * Reads an expansion tile's files off the main thread (tileData.ts fetchTileFiles): megabytes of road surface text,
 * which stopped the game while a phone read them. The road surfaces go back as number arrays, handed over uncopied.
 */
import { packLayers } from '../geo/roadLayers';
import { fetchTileFiles, type TileIndexEntry } from './tileData';

self.onmessage = async (e: MessageEvent<{ id: number; entry: TileIndexEntry }>) => {
  const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);
  try {
    const { grey, roads } = await fetchTileFiles(e.data.entry);
    const { layers, buffers } = packLayers(roads.layers);
    post({ id: e.data.id, grey, roads: { ...roads, layers } }, buffers);
  } catch (err) { post({ id: e.data.id, error: String((err as Error)?.message ?? err) }); }
};
