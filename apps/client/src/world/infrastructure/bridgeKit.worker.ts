/** Builds a bridge's meshes (all levels) and draws its textures off the main thread; answers kitLoader.ts. */
import { drawImage, packLevel, TEXTURE_NAMES } from './kitData.ts';
import type { InterchangeContract, Lod } from './bridgeKit.ts';

const port = self as unknown as { onmessage: (e: MessageEvent<InterchangeContract>) => void; postMessage: (m: unknown, t?: Transferable[]) => void };
port.onmessage = async (e) => {
  try {
    const levels = ([0, 1, 2] as Lod[]).map((l) => packLevel(e.data, l));
    const images = await Promise.all(TEXTURE_NAMES.map(async (n) => [n, await createImageBitmap(drawImage(n, e.data, new OffscreenCanvas(1, 1)), { imageOrientation: 'flipY', premultiplyAlpha: 'none' })] as const));
    const move = [...levels.flat().flatMap((m) => [m.position, m.normal, m.uv, m.color, m.index].map((a) => a.buffer)), ...images.map(([, b]) => b)];
    port.postMessage({ levels, images }, move as Transferable[]);
  } catch (err) { port.postMessage({ error: String(err) }); }
};
