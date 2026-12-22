/**
 * A GEO-3A road surface layer: triangles in plan (x, z pairs) and the outlines its side faces follow. A layer read
 * in a worker comes as number arrays (`ringPoints` in place of `rings`), which are handed over without copying. Pure.
 */
export type Ring = [number, number][];
export interface FlatRings { xz: Float64Array; /** Ring k is the points start[k]..start[k + 1]. */ start: Uint32Array }
export interface RoadLayer { pos: ArrayLike<number>; idx: ArrayLike<number>; height: number; rings?: Ring[]; ringPoints?: FlatRings }

export function flatRings(rings: Ring[]): FlatRings {
  const start = new Uint32Array(rings.length + 1);
  rings.forEach((r, k) => { start[k + 1] = start[k] + r.length; });
  const xz = new Float64Array(start[rings.length] * 2);
  let i = 0;
  for (const r of rings) for (const [x, z] of r) { xz[i++] = x; xz[i++] = z; }
  return { xz, start };
}
/** The layers as number arrays, and the buffers to hand over. */
export function packLayers(layers: Record<string, RoadLayer>) {
  const out: Record<string, RoadLayer> = {}, buffers: ArrayBuffer[] = [];
  for (const [k, l] of Object.entries(layers)) {
    const { rings, ...rest } = l;
    const pos = Float64Array.from(l.pos), idx = Uint32Array.from(l.idx), ringPoints = rings ? flatRings(rings) : undefined;
    out[k] = { ...rest, pos, idx, ...(ringPoints ? { ringPoints } : {}) };
    buffers.push(pos.buffer, idx.buffer, ...(ringPoints ? [ringPoints.xz.buffer as ArrayBuffer, ringPoints.start.buffer as ArrayBuffer] : []));
  }
  return { layers: out, buffers };
}
