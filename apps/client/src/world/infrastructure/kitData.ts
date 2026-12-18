/**
 * Everything a bridge needs before the GPU is involved: the meshes of all three levels as typed arrays, and the images.
 * Runs in a worker (bridgeKit.worker.ts); kitLoader.ts falls back to the main thread where there is none.
 */
import { buildInterchange, KIT_PARTS, type InterchangeContract, type KitPart, type Lod } from './bridgeKit.ts';
import { drawTexture, TEXTURES, type Ctx, type TextureName } from './kitTextures.ts';
import type { MeshData } from './meshData.ts';

export interface PackedMesh {
  part: KitPart; position: Float32Array; uv: Float32Array; index: Uint16Array | Uint32Array;
  /** four bytes a vertex (the fourth unused): GPUs want attributes aligned */ normal: Int8Array; color: Uint8Array;
  sphere: [number, number, number, number];
}
export function pack(part: KitPart, m: MeshData): PackedMesh {
  const n = m.pos.length / 3, color = new Uint8Array(n * 4), normal = new Int8Array(n * 4), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const s = m.shade[i], v = Math.round(Math.min(1, s * s) * 255); // shades are perceptual; vertex colours are linear
    color[i * 4] = color[i * 4 + 1] = color[i * 4 + 2] = v; color[i * 4 + 3] = 255;
    for (let k = 0; k < 3; k++) { normal[i * 4 + k] = Math.round(m.nor[i * 3 + k] * 127); const p = m.pos[i * 3 + k]; if (p < lo[k]) lo[k] = p; if (p > hi[k]) hi[k] = p; }
  }
  const c = lo.map((v, k) => (v + hi[k]) / 2);
  return { part, position: new Float32Array(m.pos), normal, uv: new Float32Array(m.uv), color, index: n < 65_536 ? new Uint16Array(m.idx) : new Uint32Array(m.idx), sphere: [c[0], c[1], c[2], Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2])] };
}
export const packedBytes = (m: PackedMesh) => m.position.byteLength + m.normal.byteLength + m.uv.byteLength + m.color.byteLength + m.index.byteLength;
export function packLevel(c: InterchangeContract, lod: Lod): PackedMesh[] {
  const M = buildInterchange(c, lod);
  return KIT_PARTS.filter((p) => M[p].idx.length).map((p) => pack(p, M[p]));
}

export function drawImage<T extends OffscreenCanvas | HTMLCanvasElement>(name: TextureName, c: InterchangeContract, canvas: T): T {
  canvas.width = TEXTURES[name].w; canvas.height = TEXTURES[name].h;
  drawTexture(name, canvas.getContext('2d') as Ctx, c.signs);
  return canvas;
}
export const TEXTURE_NAMES = Object.keys(TEXTURES) as TextureName[];
