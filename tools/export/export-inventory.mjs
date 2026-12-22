#!/usr/bin/env node
/**
 * Per-file scene inventory of the shipped 3D models (register FND-12; MAC M0 "playable, missing, restricted").
 *
 * For every model file under apps/client/public/models it records:
 *   - path and size;
 *   - which vehicle it belongs to, for vehicle files (from the fleet manifests);
 *   - its licence state:
 *       - from assets/licences/vehicles.json for vehicles;
 *       - "local only" for models/dev-only;
 *       - otherwise whether docs/asset-register.md names the file or its stem;
 *   - which source files name it directly.
 * It also lists model paths that the code or a manifest names but that do not exist on disk ("missing").
 *
 * Nothing is guessed. A file that no source names directly is reported as "no direct reference found". It may still be
 * loaded through a built path such as `${id}_far.glb`, so this is not proof it is unused.
 *
 * Usage: node tools/export/export-inventory.mjs
 * Output: docs/assets/scene-inventory.json and docs/assets/scene-inventory.md
 */
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PUB = join(ROOT, 'apps/client/public');
const MODELS = join(PUB, 'models');
const SRC = join(ROOT, 'apps/client/src');
const MODEL_EXT = new Set(['.glb', '.gltf', '.fbx']);
const AUDIO_EXT = new Set(['.aac', '.mp3', '.ogg', '.wav', '.m4a']);

const walk = (dir, keep) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    return d.isDirectory() ? walk(p, keep) : keep(p) ? [p] : [];
  });
const rel = (p) => relative(ROOT, p).split('\\').join('/');

// ---- sources that can name a model
const srcFiles = walk(SRC, (p) => /\.(tsx?|json|mjs|js)$/.test(p));
const srcText = new Map(srcFiles.map((p) => [rel(p), readFileSync(p, 'utf8')]));
const register = readFileSync(join(ROOT, 'docs/asset-register.md'), 'utf8');
// raw originals that the client build leaves out (apps/client/vite.config.ts names them as quoted stems)
const viteText = readFileSync(join(ROOT, 'apps/client/vite.config.ts'), 'utf8');
const keptOutOfBuild = (stem) => viteText.includes(`'${stem}'`);
const licences = JSON.parse(readFileSync(join(ROOT, 'assets/licences/vehicles.json'), 'utf8'));
const licenceOf = new Map();
for (const group of ['vehicles', 'ownerMade', 'uploads'])
  for (const v of licences[group] ?? []) licenceOf.set(v.id, { group, status: v.status, licence: v.licence ?? null });

// ---- vehicle files from the manifests
const vehicleOfPath = new Map();
// vehicleManifest.json (the older street vehicles) uses other ids; find the licence id through the same source file name
const fleetBySource = new Map(Object.values(JSON.parse(readFileSync(join(SRC, 'world/vehicles/fleetManifest.json'), 'utf8'))).map((e) => [e.source, e.id]));
for (const f of ['fleetManifest', 'cityFleet', 'uploadedFleet', 'vehicleManifest']) {
  const file = join(SRC, 'world/vehicles', `${f}.json`);
  const m = JSON.parse(readFileSync(file, 'utf8'));
  const entries = Array.isArray(m) ? m : Object.values(m);
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    for (const p of JSON.stringify(e).match(/\/models\/[^"]+?\.(?:glb|gltf)/g) ?? [])
      if (!vehicleOfPath.has(p)) {
        const viaSource = f === 'vehicleManifest' ? fleetBySource.get(e.source) ?? null : null;
        vehicleOfPath.set(p, { manifest: `${f}.json`, id: e.id ?? null, licenceId: viaSource ?? e.id ?? null, licenceIdMatchedBySourceFile: !!viaSource, name: e.name ?? null, manifestLicence: e.licence ?? null });
      }
  }
}

// ---- every model file
const files = [...walk(MODELS, (p) => MODEL_EXT.has(extname(p).toLowerCase())), ...walk(join(PUB, 'audio'), (p) => AUDIO_EXT.has(extname(p).toLowerCase()))];
const LOD = /(_near|_mid|_far|_lod\d|_low)$/;
const items = files.map((p) => {
  const publicPath = '/' + relative(PUB, p).split('\\').join('/');
  const name = basename(p);
  const stem = name.slice(0, -extname(name).length);
  const parts = publicPath.split('/');
  const group = parts[1] === 'audio' ? 'audio' : parts.length === 3 ? '(root)' : parts[2];
  const vehicle = vehicleOfPath.get(publicPath) ?? null;
  const refs = [...srcText].filter(([, t]) => t.includes(name) || t.includes(publicPath)).map(([f]) => f);
  const stemRefs = refs.length ? [] : [...srcText].filter(([, t]) => t.includes(stem.replace(LOD, ''))).map(([f]) => f);
  const dirPublic = publicPath.slice(0, publicPath.lastIndexOf('/') + 1);
  const builtRefs = refs.length || stemRefs.length ? [] : [...srcText].filter(([, t]) => t.includes(dirPublic + '${')).map(([f]) => f);

  let licence;
  if (publicPath.startsWith('/models/dev-only/')) licence = { state: 'local only: never in a release build' };
  else if (vehicle?.licenceId && licenceOf.has(vehicle.licenceId)) licence = { state: licenceOf.get(vehicle.licenceId).status, record: `assets/licences/vehicles.json (${licenceOf.get(vehicle.licenceId).group}, id ${vehicle.licenceId})` };
  else if (vehicle) licence = { state: 'no record in vehicles.json', manifestLicence: vehicle.manifestLicence };
  else {
    const named = register.includes(name) || register.includes(stem.replace(LOD, ''));
    const folderNamed = !named && register.includes(dirPublic.slice(1));
    licence = { state: named ? 'named in docs/asset-register.md' : folderNamed ? 'folder named in docs/asset-register.md' : 'not named in docs/asset-register.md' };
  }

  let status;
  if (publicPath.startsWith('/models/dev-only/')) status = 'restricted';
  else if (vehicle && licence.state !== 'verified') status = 'restricted';
  else if (refs.length || vehicle) status = 'referenced';
  else if (stemRefs.length) status = 'referenced by stem';
  else if (builtRefs.length) status = 'folder loaded through a built path';
  else status = 'no direct reference found';

  const excluded = publicPath.startsWith('/models/dev-only/') || keptOutOfBuild(stem);
  return { path: publicPath, group, bytes: statSync(p).size, keptOutOfBuild: excluded, vehicle, licence, status, referencedBy: refs.length ? refs : stemRefs.length ? stemRefs : builtRefs };
});

// ---- named but missing
const named = new Set();
for (const [, t] of srcText) for (const m of t.matchAll(/['"`](\/models\/[A-Za-z0-9 _().,\-\/]+?\.(?:glb|gltf))['"`]/g)) named.add(m[1]);
for (const p of vehicleOfPath.keys()) named.add(p);
const missing = [...named].filter((p) => !existsSync(join(PUB, p))).sort();

// ---- summary
const by = (k) => items.reduce((a, it) => ((a[k(it)] = (a[k(it)] ?? 0) + 1), a), {});
const mb = (n) => Math.round((n / 1048576) * 10) / 10;
const sumBy = (k) => items.reduce((a, it) => ((a[k(it)] = (a[k(it)] ?? 0) + it.bytes), a), {});
const sh = (c) => { try { return execSync(c, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return null; } };
const out = {
  schema: 'naija-life.scene-inventory',
  version: 1,
  generated: new Date().toISOString(),
  commit: sh('git rev-parse HEAD'),
  workingTreeDirty: !!sh('git status --porcelain'),
  counts: { files: items.length, byGroup: by((i) => i.group), byStatus: by((i) => i.status), byLicence: by((i) => i.licence.state), missing: missing.length },
  megabytesByGroup: Object.fromEntries(Object.entries(sumBy((i) => i.group)).map(([k, v]) => [k, mb(v)])),
  missing,
  items,
};
writeFileSync(join(ROOT, 'docs/assets/scene-inventory.json'), JSON.stringify(out, null, 2) + '\n');

// ---- readable summary
const table = (obj, h) => [`| ${h} | Files |`, '|---|---|', ...Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`)].join('\n');
const restricted = items.filter((i) => i.status === 'restricted');
const restrictedVehicles = [...new Set(restricted.filter((i) => i.vehicle?.id).map((i) => `${i.vehicle.id} (${i.licence.state})`))].sort();
const md = `# Scene inventory (generated)

Generated by \`node tools/export/export-inventory.mjs\` on ${out.generated.slice(0, 10)} at commit \`${(out.commit ?? '').slice(0, 7)}\`${out.workingTreeDirty ? ', with uncommitted changes in the working tree' : ''}.
Full per-file list: \`docs/assets/scene-inventory.json\`. Register row FND-12.

**Rule:** "no direct reference found" means no source file names the file. It may still load through a built path. **It
is not proof the file is unused, so do not delete on this basis.** "Named in docs/asset-register.md" means the register
mentions it. It is not proof of rights (CLAUDE.md rule 9).

## By status

${table(out.counts.byStatus, 'Status')}

## By licence state

${table(out.counts.byLicence, 'Licence state')}

## By folder

| Folder | Files | MB |
|---|---|---|
${Object.entries(out.counts.byGroup).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} | ${out.megabytesByGroup[k]} |`).join('\n')}

## Restricted vehicles (not verified for release)

${restrictedVehicles.map((v) => `- ${v}`).join('\n') || '- none'}

## No direct reference found (check before any clean-up; never delete without the owner's approval)

${items.filter((i) => i.status === 'no direct reference found').map((i) => `- \`${i.path}\` (${mb(i.bytes)} MB)${i.keptOutOfBuild ? ': raw original, kept out of the build by \`vite.config.ts\`' : ''}`).join('\n') || '- none'}

Files kept out of the client build (raw originals and dev-only): ${items.filter((i) => i.keptOutOfBuild).length}, ${mb(items.filter((i) => i.keptOutOfBuild).reduce((a, i) => a + i.bytes, 0))} MB.

## Not named in the asset register (record source and rights)

${[...new Set(items.filter((i) => i.licence.state === 'not named in docs/asset-register.md').map((i) => i.path.slice(0, i.path.lastIndexOf('/') + 1)))].map((d) => `- \`${d}\`: ${items.filter((i) => i.licence.state === 'not named in docs/asset-register.md' && i.path.startsWith(d) && !i.path.slice(d.length).includes('/')).length} files`).join('\n') || '- none'}

## Named in code or a manifest but missing on disk (${missing.length})

${missing.map((m) => `- \`${m}\``).join('\n') || '- none'}

## Not covered

- Sound effects: made in code at run time; no files. Music: the six songs listed under audio, written as code and rendered (\`tools/audio/theme/\`).
- Textures inside models: not listed on their own.
- Triangle counts: not measured by this script.
- Shared ownership (Sulex or Crusher): not recorded per file.
`;
writeFileSync(join(ROOT, 'docs/assets/scene-inventory.md'), md);
console.log(`files ${items.length}; missing ${missing.length};`, JSON.stringify(out.counts.byStatus));
