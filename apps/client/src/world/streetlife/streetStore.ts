import * as THREE from 'three';
import { atOnce, inSlices } from '../../engine/timeSlice';
import { VEHICLE_MODELS_ACTIVE } from '../vehicles/vehicleAvailability';
import { VEHICLE_PLACEMENTS, vehicleCollider } from '../vehicles/vehiclePlacements';
import { streetMaterials } from './materials';
import { buildStreetJob, type BuiltStreet } from './streetBuild';
import type { StreetMessage, StreetRequest } from './streetBuild.worker';
import type { GraphicsQuality } from '../../types';

/**
 * The street made ready before it joins the world: its geometry in a worker, its pictures a little per frame. Only the
 * next visit's street is held (it is handed over, not kept), so it costs no memory while the player is elsewhere.
 */
let ready: { quality: GraphicsQuality; street: BuiltStreet } | null = null;
let pending: { quality: GraphicsQuality; done: Promise<void> } | null = null;

const vehicles = () => (VEHICLE_MODELS_ACTIVE ? VEHICLE_PLACEMENTS.map(vehicleCollider) : []);

function inWorker(quality: GraphicsQuality): Promise<BuiltStreet> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./streetBuild.worker.ts', import.meta.url), { type: 'module' });
    w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'street worker failed')); };
    w.onmessage = (e: MessageEvent<StreetMessage>) => {
      w.terminate();
      const geometries = new Map<string, THREE.BufferGeometry>();
      for (const p of e.data.parts) {
        const g = new THREE.BufferGeometry();
        for (const a of p.attributes) g.setAttribute(a.name, new THREE.BufferAttribute(a.array, a.itemSize));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.sphere[0], p.sphere[1], p.sphere[2]), p.sphere[3]);
        geometries.set(p.key, g);
      }
      ok({ geometries, colliders: e.data.colliders, trees: e.data.trees });
    };
    w.postMessage({ quality, vehicles: vehicles() } satisfies StreetRequest);
  });
}

/** Resolves when the street can be mounted without a freeze. If it fails, mounting still builds it at once, as before. */
export function prepareStreet(quality: GraphicsQuality): Promise<void> {
  if (ready?.quality === quality || shown?.quality === quality) return Promise.resolve();
  if (pending?.quality === quality) return pending.done;
  const mine = { quality, done: Promise.resolve() };
  mine.done = Promise.all([inWorker(quality), inSlices(streetMaterials.prepare())])
    .then(([street]) => { if (pending === mine) ready = { quality, street }; else street.geometries.forEach((g) => g.dispose()); })
    .catch((e) => console.error('street not prepared:', e))
    .finally(() => { if (pending === mine) pending = null; });
  pending = mine;
  return mine.done;
}

/**
 * The street on show. The estate is drawn by its own world and, from outside, by Wuse II (EstateInWuse.tsx): crossing between
 * them hands the same geometry over, so nothing is built or sent to the GPU again at the entrance.
 */
let shown: { quality: GraphicsQuality; street: BuiltStreet; users: number } | null = null;
/** The street for mounting: the one on show, the prepared one, else built here and now. Pair with holdStreet. */
export function streetFor(quality: GraphicsQuality): BuiltStreet {
  if (shown?.quality === quality) return shown.street;
  const r = ready; ready = null;
  if (r && r.quality !== quality) r.street.geometries.forEach((g) => g.dispose());
  pending = null; // a late answer is not needed any more
  const street = r?.quality === quality ? r.street : atOnce(buildStreetJob(quality, vehicles()));
  street.geometries.forEach((g) => { g.userData.shared = true; });
  const before = shown;
  shown = { quality, street, users: 0 };
  if (before && !before.users) before.street.geometries.forEach((g) => g.dispose());
  return street;
}
/** Keeps the street while it is drawn. Freed some seconds after its last user has gone (the other view may be mounting). */
export function holdStreet(street: BuiltStreet): () => void {
  const s = shown?.street === street ? shown : null;
  if (s) s.users++;
  return () => {
    if (s) s.users--;
    setTimeout(() => {
      if (s && s.users > 0) return;
      if (shown === s) shown = null;
      street.geometries.forEach((g) => g.dispose());
    }, 8000);
  };
}
