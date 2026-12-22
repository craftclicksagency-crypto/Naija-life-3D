import type { ServiceKind } from '@naija-life/shared';
import data from './geo/modelSiteData.ts';

/**
 * Wuse II's named places and the owner's building models on real OpenStreetMap buildings (tools/geo/build-model-sites.ts,
 * owner 21 Dec 2026): banks, hotels and clubs under their real OSM names; Wuse Market (the owner's Market El Naija model at the real
 * market ground); generic corner shops; property for sale (the owner's buildings on real plots, the Estate app).
 * Pure (no three.js, no React): the tiles, physics, services and map read it.
 *
 * The market's and the hotel's models are for the owner's own game only (models/dev-only, as the town: townPlan.ts), so without them
 * the market, its levelled ground and its colliders do not exist, and the hotel keeps its generated look (DEV_ONLY).
 */
type XZ = [number, number];
export interface ModelSite {
  id: string;
  kind: 'bank' | 'hotel' | 'club' | 'market' | 'shop' | 'property';
  name: string | null;
  evidence: string;
  osm: string | null;
  osmBuilding: number;
  tile: string;
  model: { id: string; folder: string; k: number; centre: XZ; yaw: number } | null;
  door: XZ;
  footprint: XZ[];
  pad?: { centre: XZ; yaw: number; half: XZ; y: number; bank: number };
  /** The room inside (interiors/roomLayout.ts): centre, yaw (its +z, the door's wall, faces the street), inner width and depth. */
  room?: { centre: XZ; yaw: number; w: number; d: number; top?: number };
  /** For sale in the Estate app (kind 'property'; gameplay/propertyOwnership.ts): use, listing name, price (naira, a game value), nearest named road. */
  property?: { use: 'home' | 'shop' | 'office' | 'health'; label: string; price: number; street: string | null };
}

/** Set by vite.config.ts: the ids of the owner's local-only building models (models/dev-only/buildings) on this machine. */
declare const __DEV_ONLY_BUILDINGS__: string[];
const DEV_ONLY: ReadonlySet<string> = new Set((!!import.meta.env?.DEV || import.meta.env?.MODE === 'android-perf') && typeof __DEV_ONLY_BUILDINGS__ !== 'undefined' ? __DEV_ONLY_BUILDINGS__ : []);
const usable = (m: NonNullable<ModelSite['model']>) => !m.folder.startsWith('dev-only') || DEV_ONLY.has(m.id);
export const MARKET_ALLOWED = DEV_ONLY.has('market-el-naija');
export const MARKET_COLLIDERS = '/models/dev-only/buildings/market-el-naija.json';

/** Without its local-only model a place keeps its building's generated look (the hotel), or is left out: the market (it has no
 *  building of its own) and a property for sale (the penthouse: its listing is the model, so the building stays an ordinary one). */
export const MODEL_SITES: readonly ModelSite[] = (data.sites as unknown as ModelSite[])
  .map((s) => (s.model && !usable(s.model) ? { ...s, model: null, pad: undefined } : s))
  .filter((s) => (s.kind !== 'market' && s.kind !== 'property') || s.model);
export const modelSiteById = (id: string) => MODEL_SITES.find((s) => s.id === id) ?? null;
/** OSM buildings whose generated look is replaced by a model (their colliders stay). */
export const MODEL_SITE_IDS: ReadonlySet<number> = new Set(MODEL_SITES.filter((s) => s.model).map((s) => s.osmBuilding));

/** What each kind of place offers at its door (packages/shared ServiceKind; gameplay/services.ts). */
export const SITE_SERVICES: Record<ModelSite['kind'], ServiceKind[]> = {
  bank: ['banking'],
  hotel: ['hotel'],
  club: ['recreation'],
  market: ['shopping'],
  shop: ['shopping'],
  property: [],
};
export const siteLabel = (s: ModelSite) => s.name ?? s.property?.label ?? (s.kind === 'shop' ? 'Corner shop' : s.kind);

const smooth = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
/** A section's levelled ground for a flat model (the market), wrapped round its own ground; null if it has none. */
export function sitePadFor(tileId: string): ((x: number, z: number, base: number) => number) | null {
  const pads = MODEL_SITES.filter((s) => s.tile === tileId && s.pad).map((s) => s.pad!);
  if (!pads.length) return null;
  return (x, z, base) => {
    for (const p of pads) {
      const dx = x - p.centre[0], dz = z - p.centre[1], c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      // into the model's frame (three.js yaw about y: the model's x is (c, -s), its z is (s, c))
      const u = dx * c - dz * s, v = dx * s + dz * c;
      const d = Math.hypot(Math.max(Math.abs(u) - p.half[0], 0), Math.max(Math.abs(v) - p.half[1], 0));
      if (d < p.bank) return p.y + (base - p.y) * smooth(d / p.bank);
    }
    return base;
  };
}
