/**
 * Release gate for third-party models: every vehicle the game ships (world/vehicles/fleetManifest.json, the
 * approved private cars, and world/vehicles/cityFleet.json, the city fleet: bus, police, bikes, SUVs, sports cars)
 * must have a complete record in assets/licences/vehicles.json with status 'verified', and no withdrawn
 * model (no usable licence) may be anywhere in the game's public files or in a build. Exits 1 and lists
 * what blocks the release otherwise. The development build and dev server never run this.
 *
 * Usage: node tools/release/check-licences.mjs   (npm run release:check-licences; part of build:release)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REQUIRED = ['title', 'creator', 'sourceUrl', 'licence', 'licenceUrl', 'status'];
/**
 * Owner-made models (owner decision, 16 Dec 2026): models the owner generated themselves (Meshy AI Pro) have no source page.
 * Their record, in the register's `ownerMade` list, names the tool and when the owner stated the rights. The owner's
 * statement is the evidence (embedded file metadata never is). Trademarks are not covered by it: a record with a brand
 * concern stays 'unresolved'.
 */
const REQUIRED_OWNER_MADE = ['title', 'creator', 'tool', 'statedOn', 'licence', 'status'];
const ALLOWED = /^(CC0-1\.0|CC-BY-[0-9.]+|commercial:.+)$/;

/**
 * Withdrawn models, by file name: the Buick Riviera (non-commercial licence), the Toyota Corolla E100
 * (`corolla.glb`, `toyota_corolla_e100*`), the Toyota Hiace and the Silver Lightning FBX (no usable licence).
 * The Toyota GR Corolla (`gr_corolla*`) is a different, verified model.
 */
export const WITHDRAWN = /buick|hiace|silver.?lightning|silvrlight|corolla_e100|(^|\/)corolla\.(glb|gltf|fbx)$/i;

/** Files under the given folders (recursively; missing folders are skipped) whose names match WITHDRAWN. */
export function withdrawnFiles(dirs) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (WITHDRAWN.test(p.replace(/\\/g, '/'))) out.push(p);
    }
  };
  for (const d of dirs) if (fs.existsSync(d)) walk(d);
  return out;
}

/** Every vehicle model the game ships, by id: the approved fleet, the city fleet and the owner's uploaded cars. */
export function shippedVehicles(root = ROOT) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'apps/client/src/world/vehicles', f), 'utf8'));
  return { ...read('fleetManifest.json'), ...read('cityFleet.json'), ...read('uploadedFleet.json') };
}

/** Problems that block a release (empty = release allowed). */
export function licenceBlockers(manifest, register) {
  const out = [];
  if (!register.modifications) out.push('register: no description of the modifications (CC BY requires indicating changes)');
  const byId = new Map(register.vehicles.map((v) => [v.id, v]));
  const ownerMade = new Map((register.ownerMade ?? []).map((v) => [v.id, v]));
  for (const id of Object.keys(manifest)) {
    if (byId.has(id) && ownerMade.has(id)) { out.push(`${id}: two licence records (downloaded and owner-made)`); continue; }
    const owned = ownerMade.has(id);
    const r = owned ? ownerMade.get(id) : byId.get(id);
    if (!r) { out.push(`${id}: no licence record`); continue; }
    const missing = (owned ? REQUIRED_OWNER_MADE : REQUIRED).filter((k) => !r[k]);
    if (missing.length) out.push(`${id}: record incomplete (${missing.join(', ')})`);
    if (r.licence && !ALLOWED.test(r.licence)) out.push(`${id}: licence ${r.licence} does not allow commercial release`);
    if (r.status !== 'verified') out.push(`${id}: ${r.status ?? 'unknown'}: ${(r.concerns ?? []).join(' ') || 'not verified'}`);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const manifest = shippedVehicles();
  const register = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/licences/vehicles.json'), 'utf8'));
  const blockers = licenceBlockers(manifest, register);
  // withdrawn models must not be in the game's public files or a previous build's output
  for (const f of withdrawnFiles([path.join(ROOT, 'apps/client/public'), path.join(ROOT, 'apps/client/dist')])) blockers.push(`withdrawn model present: ${path.relative(ROOT, f)}`);
  if (blockers.length) {
    console.error(`Release blocked: ${blockers.length} licence issue(s) in the shipped vehicle models.\n`);
    for (const b of blockers) console.error(`  - ${b}\n`);
    console.error('Resolve them (verify the origin, or remove the model from the fleet with the owner\'s approval) and update assets/licences/vehicles.json (downloaded models in vehicles, the owner\'s own models in ownerMade).');
    process.exit(1);
  }
  console.log(`Licences OK: ${Object.keys(manifest).length} vehicle models verified.`);
}
