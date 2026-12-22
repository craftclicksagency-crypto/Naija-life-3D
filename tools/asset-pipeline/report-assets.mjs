/**
 * Asset capability report (read-only on models and code). Writes two generated documents:
 *   docs/assets/character-capabilities.md: for every character the game can load, the clips embedded in its GLB,
 *     joints, triangles and file size, and which clip each animation state actually plays, resolved with the
 *     engine's own resolveClipBinding. Bindings that point to clips missing from the file are listed.
 *   docs/assets/vehicle-metadata.md: for every shipped vehicle, dimensions, wheels, seats, door access points,
 *     exits, LOD triangles and file sizes, licence status, and the mobile triangle budget check.
 * Only the GLB header and JSON chunk are read, never whole files.
 *
 * Run after adding or changing a model: node tools/asset-pipeline/report-assets.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT = path.join(ROOT, 'apps/client');
const PUBLIC = path.join(CLIENT, 'public');
const OUT = path.join(ROOT, 'docs/assets');
/** Visual Asset Master Checklist §19 starting budgets (triangles). */
const BUDGET = { vehicle: [8000, 20000], character: [10000, 25000], npc: [1000, 5000] };

/** The JSON chunk of a GLB, read without loading the binary chunk. */
function glbJson(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(20);
    fs.readSync(fd, head, 0, 20, 0);
    if (head.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
    const len = head.readUInt32LE(12);
    const json = Buffer.alloc(len);
    fs.readSync(fd, json, 0, len, 20);
    return JSON.parse(json.toString('utf8'));
  } finally {
    fs.closeSync(fd);
  }
}

function glbFacts(url) {
  const file = path.join(PUBLIC, decodeURI(url.split('?')[0]));
  if (!fs.existsSync(file)) return { missing: true, file };
  const g = glbJson(file);
  let tris = 0;
  for (const n of g.nodes ?? []) {
    if (n.mesh === undefined) continue;
    for (const p of g.meshes[n.mesh].primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const acc = g.accessors[p.indices ?? p.attributes.POSITION];
      tris += Math.floor(acc.count / 3);
    }
  }
  return {
    file,
    MB: fs.statSync(file).size / 1048576,
    tris,
    joints: Math.max(0, ...(g.skins ?? []).map((s) => s.joints.length)),
    clips: (g.animations ?? []).map((a, i) => a.name || `animation_${i}`),
    textures: (g.images ?? []).length,
  };
}

async function loadModules() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-report-'));
  const outfile = path.join(tmp, 'bundle.mjs');
  await build({
    stdin: {
      contents: `export { CHARACTER_ASSETS, resolveClipBinding } from './src/character/config/characterAssets';
export { fleetSpec, fleetGameInfo } from './src/world/vehicles/fleetSpecs';`,
      resolveDir: CLIENT, loader: 'ts',
    },
    bundle: true, platform: 'node', format: 'esm', outfile, logLevel: 'error',
    loader: { '.json': 'json' },
  });
  try {
    return await import(pathToFileURL(outfile).href);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const mb = (x) => (x === undefined ? 'n/a' : x.toFixed(1) + ' MB');
const k = (n) => (n === undefined || n === null ? 'n/a' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
const fmt = (v) => (v ? `[${v.map((x) => x.toFixed(2)).join(', ')}]` : 'n/a');
const within = (n, [, hi]) => (n <= hi ? 'within' : `**${(n / hi).toFixed(1)}× over**`);

function characterReport(m) {
  const A = m.CHARACTER_ASSETS;
  const states = [...new Set(Object.values(A).flatMap((c) => Object.keys(c.clipBindings)))];
  const lines = [];
  const summary = [];
  const broken = [];
  for (const [id, c] of Object.entries(A)) {
    const f = c.glbUrl ? glbFacts(c.glbUrl) : { missing: true };
    if (f.missing) {
      summary.push(`| \`${id}\` | ${c.displayName} | ${c.glbUrl ?? 'none'} | **file missing** | | | | |`);
      continue;
    }
    const available = new Set(f.clips);
    // derived clips (e.g. a standing pose taken from a walk) exist when their source clip exists
    for (const b of Object.values(c.clipBindings)) if (b.clip.startsWith('derived:') && b.derivedFrom && available.has(b.derivedFrom)) available.add(b.clip);
    const plays = {};
    for (const s of states) {
      const r = m.resolveClipBinding(s, c, available);
      const own = c.clipBindings[s];
      const direct = own && r && (r.clip === own.clip || (own.clipMatch ?? []).some((t) => r.clip.toLowerCase().includes(t.toLowerCase())));
      plays[s] = !r ? '—' : direct ? r.clip : `↳ ${r.clip}`;
    }
    for (const [s, b] of Object.entries(c.clipBindings)) {
      if (b.clip.startsWith('derived:')) { if (!available.has(b.clip)) broken.push(`\`${id}\` ${s}: ${b.clip} needs \`${b.derivedFrom}\`, not in the file`); continue; }
      const hit = available.has(b.clip) || [...available].some((n) => n.toLowerCase() === b.clip.toLowerCase() || (b.clipMatch ?? []).some((t) => n.toLowerCase().includes(t.toLowerCase())));
      if (!hit) broken.push(`\`${id}\` ${s}: binds \`${b.clip}\`, which is not in the file`);
    }
    const role = id.startsWith('boy') || id.startsWith('girl') || id === 'street_resident' || id === 'citizen_male' || id === 'rider' ? BUDGET.npc : BUDGET.character;
    summary.push(`| \`${id}\` | ${c.displayName} | \`${decodeURI(c.glbUrl)}\` | ${mb(f.MB)} | ${k(f.tris)} (${within(f.tris, role)}) | ${f.joints} | ${f.clips.length ? f.clips.map((x) => '`' + x + '`').join(', ') : 'none'} | ${c.metadata?.license ?? 'n/a'} |`);
    lines.push(`| \`${id}\` | ${states.map((s) => plays[s]).join(' | ')} |`);
  }
  return `# Character capabilities

Generated by \`tools/asset-pipeline/report-assets.mjs\`. Do not edit by hand; rerun it after changing a model or
\`characterAssets.ts\`. Facts come from each GLB's own header and the engine's clip resolver.

## Files

Triangle budgets (Visual Asset Master Checklist §19): main playable character 10k–25k; background NPC and child 1k–5k.

| Id | Name | Loaded file | Size | Triangles | Joints | Embedded clips | Licence (config) |
|---|---|---|---|---|---|---|---|
${summary.join('\n')}

## What each animation state plays

A clip name means the state has its own clip. \`↳ name\` means the state has no clip of its own and falls back to
another state's clip (for example, wave playing a walk). \`—\` means nothing plays.

| Id | ${states.join(' | ')} |
|---|${states.map(() => '---').join('|')}|
${lines.join('\n')}

## Bindings that point to clips missing from the file (${broken.length})

${broken.length ? broken.map((b) => '- ' + b).join('\n') : 'None.'}
`;
}

function vehicleReport(m) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(CLIENT, 'src/world/vehicles', f), 'utf8'));
  const fleet = read('fleetManifest.json');
  const city = read('cityFleet.json');
  const register = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/licences/vehicles.json'), 'utf8'));
  // downloaded models (vehicles) and the owner's own models (ownerMade) are both licence records
  const lic = new Map([...register.vehicles, ...(register.ownerMade ?? [])].map((v) => [v.id, v]));
  const rows = [];
  const detail = [];
  for (const [group, man] of [['Approved private cars', fleet], ['City fleet', city]]) {
    for (const [id, e] of Object.entries(man)) {
      const spec = m.fleetSpec(e);
      const r = lic.get(id);
      const licence = r ? `${r.licence} (${r.status})` : `**none** (manifest says "${e.licence ?? 'n/a'}")`;
      rows.push(`| \`${id}\` | ${e.name} | ${group} | ${e.size.length.toFixed(2)} × ${e.size.width.toFixed(2)} × ${e.size.height.toFixed(2)} | ${k(e.near?.triangles)} (${within(e.near?.triangles ?? 0, BUDGET.vehicle)}) | ${mb(e.near?.MB)} | ${e.mid?.file === e.near?.file ? 'same as near' : k(e.mid?.triangles)} | ${k(e.far?.triangles)} | ${licence} |`);
      detail.push(`### \`${id}\`: ${e.name}

- Class ${spec?.vehicleClass ?? 'n/a'}, capacity ${spec?.capacity ?? 'n/a'}, doors ${spec?.doors ?? 'n/a'}, drive ${e.drive}, steering wheel ${e.steering ? 'measured' : '**not measured**'}
- Wheelbase ${e.wheelBase} m, track ${e.track} m
- Wheels: ${e.wheels.map((w) => `${w.id} ${fmt(w.hub)} r=${w.radius}`).join('; ')}
- Seats: ${spec?.seats?.length ? spec.seats.map((s) => `${s.id} ${fmt(s.local)}`).join('; ') : '**none**'}
- Door access: ${spec?.access?.length ? spec.access.map((a) => `${a.id}→${a.seat} ${fmt(a.local)} reach ${a.reach}`).join('; ') : '**none**'}
- Exits: ${spec?.exits?.length ? spec.exits.map((x) => `${x.id} [${x.local.map((v) => v.toFixed(2)).join(', ')}]`).join('; ') : 'none'}
- Files: near \`${e.near?.file}\`, mid \`${e.mid?.file}\`, far \`${e.far?.file}\`; source \`${e.source}\`
`);
    }
  }
  return `# Vehicle metadata

Generated by \`tools/asset-pipeline/report-assets.mjs\`. Do not edit by hand. Model-local frame: metres, nose +Z,
left side +X, tyres on y = 0. Vehicle triangle budget (checklist §19): 8k–20k for the near model.
Seat and door positions for the city fleet are configured in \`fleetSpecs.ts\`, not measured from the models.

| Id | Name | Group | L × W × H (m) | Near triangles | Near size | Mid | Far | Licence |
|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}

## Per vehicle

${detail.join('\n')}`;
}

const m = await loadModules();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'character-capabilities.md'), characterReport(m));
fs.writeFileSync(path.join(OUT, 'vehicle-metadata.md'), vehicleReport(m));
console.log('Wrote docs/assets/character-capabilities.md and docs/assets/vehicle-metadata.md');
