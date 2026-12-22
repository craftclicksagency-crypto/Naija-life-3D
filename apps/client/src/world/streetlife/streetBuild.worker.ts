/**
 * Builds the street's merged geometry off the main thread (streetBuild.ts) and posts it back as typed arrays
 * (transferred). On a Galaxy S7 the same work held the main thread for about 3 s behind the loading cover.
 */
import { buildStreetJob, type StreetColliders } from './streetBuild';
import type { Box } from './architecture';
import type { TreeSite } from '../UploadedTrees';
import { atOnce } from '../../engine/timeSlice';
import type { GraphicsQuality } from '../../types';

export interface StreetRequest { quality: GraphicsQuality; vehicles: Box[] }
export interface StreetMessage {
  ms: number;
  parts: { key: string; attributes: { name: string; array: Float32Array; itemSize: number }[]; sphere: [number, number, number, number] }[];
  colliders: StreetColliders;
  trees: TreeSite[];
}

self.onmessage = (e: MessageEvent<StreetRequest>) => {
  const t0 = performance.now();
  const built = atOnce(buildStreetJob(e.data.quality, e.data.vehicles));
  const parts: StreetMessage['parts'] = [...built.geometries].map(([key, g]) => {
    const s = g.boundingSphere!;
    return {
      key, sphere: [s.center.x, s.center.y, s.center.z, s.radius],
      attributes: Object.entries(g.attributes).map(([name, a]) => ({ name, array: a.array as Float32Array, itemSize: a.itemSize })),
    };
  });
  const msg: StreetMessage = { ms: performance.now() - t0, parts, colliders: built.colliders, trees: built.trees };
  (self as unknown as Worker).postMessage(msg, parts.flatMap((p) => p.attributes.map((a) => a.array.buffer)));
};
