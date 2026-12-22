import * as THREE from 'three';
import type { RoomKind } from './roomLayout';

/**
 * Floor and wall textures of the rooms inside Wuse II's places (owner, 22 Dec 2026: "add texture"): Poly Haven, CC0
 * (public/textures/interior/LICENCES.json; tools/asset-pipeline/build-interior-textures.mjs). Each tiles at the real size one
 * repeat shows (tile, metres), so a 20 m floor shows its boards at their true width. The club keeps its plain dark look.
 */
type Tex = { id: string; tile: number };
const LAMINATE: Tex = { id: 'laminate_floor_02', tile: 1.7 }, WOOD: Tex = { id: 'wood_floor', tile: 1.7 }, TILES: Tex = { id: 'floor_tiles_06', tile: 3 };
export const WALL_TEX: Tex = { id: 'painted_plaster_wall', tile: 2 };
export const FLOOR_TEX: Record<RoomKind, Tex | null> = { home: LAMINATE, hotel: WOOD, bank: TILES, shop: TILES, office: TILES, club: null, market: TILES, clinic: TILES };
export const wallTex = (kind: RoomKind): Tex | null => (kind === 'club' ? null : WALL_TEX);

const cache = new Map<string, THREE.Texture>();
/** One shared texture per file, repeating (the geometry's UVs carry the tiling). */
export function roomTexture(t: Tex) {
  let tex = cache.get(t.id);
  if (!tex) {
    tex = new THREE.TextureLoader().load(`/textures/interior/${t.id}.webp`);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    cache.set(t.id, tex);
  }
  return tex;
}

/** A w x h plane whose UVs count tiles of `tile` metres. */
export function tiledPlane(w: number, h: number, tile: number) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
  return g;
}

/** A box whose faces' UVs count tiles of `tile` metres (faces in three.js order: +x, -x, +y, -y, +z, -z; four corners each). */
export function tiledBox([sx, sy, sz]: [number, number, number], tile: number) {
  const g = new THREE.BoxGeometry(sx, sy, sz), uv = g.attributes.uv as THREE.BufferAttribute;
  const face: [number, number][] = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
  for (let i = 0; i < uv.count; i++) { const [a, b] = face[Math.floor(i / 4)]; uv.setXY(i, (uv.getX(i) * a) / tile, (uv.getY(i) * b) / tile); }
  return g;
}

/** A room surface: the texture tinted by the look's colour, glowing softly with it (the rooms add no lights). */
export function texturedMaterial(t: Tex, tint: string, roughness: number, glow: number) {
  const map = roomTexture(t);
  return new THREE.MeshStandardMaterial({ map, color: tint, roughness, metalness: 0, emissive: tint, emissiveMap: map, emissiveIntensity: glow, side: THREE.DoubleSide });
}
