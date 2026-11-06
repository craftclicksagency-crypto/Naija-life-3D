/**
 * Release gate for third-party models: every vehicle the game ships (world/vehicles/fleetManifest.json)
 * must have a complete record in assets/licences/vehicles.json with status 'verified'. Exits 1 and
 * lists what blocks the release otherwise. The development build and dev server never run this.
 *
 * Usage: node tools/release/check-licences.mjs   (npm run release:check-licences; part of build:release)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REQUIRED = ['title', 'creator', 'sourceUrl', 'licence', 'licenceUrl', 'status'];
const ALLOWED = /^(CC0-1\.0|CC-BY-[0-9.]+|commercial:.+)$/;

/** Problems that block a release (empty = release allowed). */
export function licenceBlockers(manifest, register) {
  const out = [];
  if (!register.modifications) out.push('register: no description of the modifications (CC BY requires indicating changes)');
  const byId = new Map(register.vehicles.map((v) => [v.id, v]));
  for (const id of Object.keys(manifest)) {
    const r = byId.get(id);
    if (!r) { out.push(`${id}: no licence record`); continue; }
    const missing = REQUIRED.filter((k) => !r[k]);
    if (missing.length) out.push(`${id}: record incomplete (${missing.join(', ')})`);
    if (r.licence && !ALLOWED.test(r.licence)) out.push(`${id}: licence ${r.licence} does not allow commercial release`);
    if (r.status !== 'verified') out.push(`${id}: ${r.status ?? 'unknown'}: ${(r.concerns ?? []).join(' ') || 'not verified'}`);
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/client/src/world/vehicles/fleetManifest.json'), 'utf8'));
  const register = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/licences/vehicles.json'), 'utf8'));
  const blockers = licenceBlockers(manifest, register);
  if (blockers.length) {
    console.error(`Release blocked: ${blockers.length} licence issue(s) in the shipped vehicle models.\n`);
    for (const b of blockers) console.error(`  - ${b}\n`);
    console.error('Resolve them (verify the origin, or remove the model from the fleet with the owner\'s approval) and update assets/licences/vehicles.json.');
    process.exit(1);
  }
  console.log(`Licences OK: ${Object.keys(manifest).length} vehicle models verified.`);
}
