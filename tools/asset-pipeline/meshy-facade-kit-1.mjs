/**
 * Abuja build plan §7, Facade kit 1 (owner approved 22 Dec 2026: "yes generate the facade kit"; about 900 credits for
 * 30 pieces, estimate from `meshy make --dry-run`). Generated on the owner's Meshy account (Meshy Pro: paid-plan outputs
 * belong to the subscriber; docs/asset-register.md).
 *
 * Each piece: text-to-3D preview, then a textured (PBR) refine, then the GLB and its thumbnail are downloaded.
 * Every paid task's id is written to the state file BEFORE it is waited on, so a rerun resumes and never pays twice.
 *
 * Usage: node tools/asset-pipeline/meshy-facade-kit-1.mjs [--only id,id]
 * Output: assets/source/meshy/facade-kit-1/<id>.glb, <id>.png, state.json (the source folder is not committed).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..');
const OUT = path.join(ROOT, 'assets/source/meshy/facade-kit-1');
fs.mkdirSync(OUT, { recursive: true });
const STATE = path.join(OUT, 'state.json');
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 1));

const STYLE = 'single modular building piece for a game, realistic everyday Abuja Nigeria city style, clean geometry, isolated, no text, no logos, no people';
const PIECES = [
  ['wall-plaster', 'flat exterior wall section 3 metres wide and 3 metres high, smooth cream cement plaster, slight weathering and rain stains at the bottom'],
  ['wall-block-painted', 'flat exterior wall section 3 metres wide and 3 metres high, painted sandcrete block wall, ochre yellow paint, visible block joints'],
  ['wall-tile-clad', 'flat exterior wall section 3 metres wide and 3 metres high, clad in brown and beige rectangular ceramic wall tiles'],
  ['wall-window-barred', 'exterior wall section 3 metres wide and 3 metres high with a casement window protected by black steel burglary bars, cream plaster wall'],
  ['wall-window-louvre', 'exterior wall section 3 metres wide and 3 metres high with a glass louvre (naco) window in an aluminium frame, painted wall'],
  ['wall-window-sliding', 'exterior wall section 3 metres wide and 3 metres high with a tinted glass aluminium sliding window, modern office wall'],
  ['wall-door-steel', 'exterior wall section 3 metres wide and 3 metres high with a dark steel security door in the centre, plastered wall'],
  ['wall-shopfront', 'ground floor shop front 3 metres wide and 3 metres high, glass front with a half-open grey roller shutter above it'],
  ['corner-plaster', 'exterior building corner pillar 3 metres high, square, smooth cream plaster'],
  ['corner-tile', 'exterior building corner pillar 3 metres high, square, clad in brown ceramic tiles'],
  ['balcony-concrete', 'concrete apartment balcony 3 metres wide with white concrete balusters, projecting slab'],
  ['balcony-steel', 'apartment balcony 3 metres wide with a black steel railing, projecting concrete slab'],
  ['bay-awning', 'open roadside shop bay 3 metres wide with a corrugated metal awning over the entrance, counter in front'],
  ['bay-glass', 'small shop bay 3 metres wide with full glass front and a plain blank fascia board above'],
  ['roof-hip-aluminium', 'section of a hip roof covered in long-span aluminium roofing sheets, light grey, 6 metres wide'],
  ['roof-gable-red', 'section of a gable roof with red long-span aluminium roofing sheets, 6 metres wide'],
  ['roof-flat-parapet', 'flat concrete roof edge section 3 metres long with a low plastered parapet wall'],
  ['water-tank', 'black plastic overhead water tank on a steel stand, typical Nigerian rooftop water storage'],
  ['fence-block', 'compound boundary fence section 3 metres long and 2.4 metres high, plastered block wall with coping on top'],
  ['fence-razor', 'compound boundary fence section 3 metres long and 2.4 metres high, painted block wall topped with coiled razor wire'],
  ['gate-sliding', 'black sliding steel compound gate 4 metres wide and 2.4 metres high, vertical bars with sheet panels'],
  ['gate-pedestrian', 'small black steel pedestrian gate 1 metre wide and 2.2 metres high in a block pillar frame'],
  ['gatehouse', 'small security gatehouse 2 by 2 metres, plastered walls, one window, flat roof, by a compound gate'],
  ['generator-house', 'small generator shed 2 by 3 metres, block walls with steel louvre vents, metal door, aluminium roof'],
  ['ac-units', 'two split air conditioner outdoor units mounted on wall brackets, white casing'],
  ['stair-external', 'external concrete staircase rising one storey 3 metres, with a black steel handrail'],
  ['satellite-dish', 'small satellite TV dish on a wall bracket, grey'],
  ['signboard-blank', 'blank rectangular wall signboard frame 3 metres wide, metal frame, plain white face'],
  ['parapet-deco', 'rooftop parapet section 3 metres long with decorative perforated concrete blocks'],
  ['canopy-entrance', 'concrete entrance canopy 4 metres wide supported by two round columns, for an office or apartment entrance'],
];

const only = process.argv.includes('--only') ? new Set(process.argv[process.argv.indexOf('--only') + 1].split(',')) : null;
const isWin = process.platform === 'win32';
function meshy(args, { timeoutMs = 1_800_000 } = {}) {
  return new Promise((resolve) => {
    const p = spawn(isWin ? 'npm.cmd' : 'npm', ['exec', '--yes', '--package=meshy-cli@0.4.0', '--', 'meshy', ...args, '--output-schema', 'v1', '--format', 'json', '--no-update-check'], { cwd: ROOT, shell: isWin });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    const t = setTimeout(() => p.kill(), timeoutMs);
    p.on('close', (code) => {
      clearTimeout(t);
      let j = null;
      try { j = JSON.parse(out.slice(out.indexOf('{'))); } catch { /* not JSON */ }
      resolve({ code, j, out, err });
    });
  });
}
const log = (id, m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${id}: ${m}`);
const q = (s) => (isWin ? `"${s.replaceAll('"', '\\"')}"` : s);

async function waitTask(id, taskId) {
  for (let i = 0; i < 4; i++) {
    const r = await meshy(['text-to-3d', 'wait', taskId, '--timeout', '900']);
    const st = r.j?.result?.task?.status ?? r.j?.result?.status;
    if (r.j?.ok && (st === 'SUCCEEDED' || !st)) return r.j.result;
    if (st === 'FAILED' || st === 'CANCELED' || st === 'EXPIRED') throw new Error(`${taskId} ${st}`);
    if (r.code === 8) { log(id, `still running (${taskId}), waiting again`); continue; }
    throw new Error(`${taskId} wait: ${r.j?.error?.message ?? r.err.slice(-300)}`);
  }
  throw new Error(`${taskId} did not finish`);
}

async function piece([id, desc]) {
  const s = (state[id] ??= {});
  if (s.done) { log(id, 'already done'); return; }
  const prompt = `${desc}. ${STYLE}`;
  if (!s.preview) {
    const r = await meshy(['text-to-3d', 'create', '--mode', 'preview', '--prompt', q(prompt), '--target-formats', 'glb', '--async']);
    const tid = r.j?.result?.submission?.task_id;
    if (!tid) { if (r.code === 9) throw Object.assign(new Error('insufficient credit'), { stop: true }); throw new Error(`preview create: ${r.j?.error?.message ?? r.err.slice(-300)}`); }
    s.preview = tid; s.prompt = prompt; save();
    log(id, `preview ${tid} submitted`);
  }
  if (!s.previewOk) { await waitTask(id, s.preview); s.previewOk = true; save(); log(id, 'preview done'); }
  if (!s.refine) {
    const r = await meshy(['text-to-3d', 'create', '--mode', 'refine', '--preview-task-id', s.preview, '--enable-pbr', 'true', '--texture-resolution', '4k', '--target-formats', 'glb', '--async']);
    const tid = r.j?.result?.submission?.task_id;
    if (!tid) { if (r.code === 9) throw Object.assign(new Error('insufficient credit'), { stop: true }); throw new Error(`refine create: ${r.j?.error?.message ?? r.err.slice(-300)}`); }
    s.refine = tid; save();
    log(id, `refine ${tid} submitted`);
  }
  if (!s.refineOk) { const res = await waitTask(id, s.refine); s.refineOk = true; s.consumed = res?.task?.consumed_credits ?? res?.consumed_credits ?? null; save(); log(id, `refine done (credits ${s.consumed ?? 'unknown'})`); }
  for (const [asset, file] of [['model.glb', `${id}.glb`], ['thumbnail.primary', `${id}.png`]]) {
    const r = await meshy(['download', '--resource', 'text-to-3d', '--task-id', s.refine, '--asset', asset, '--output', q(path.join(OUT, file))]);
    if (!r.j?.ok) log(id, `download ${asset}: ${r.j?.error?.message ?? r.err.slice(-200)}`);
  }
  s.done = fs.existsSync(path.join(OUT, `${id}.glb`)); save();
  log(id, s.done ? 'saved' : 'model file missing');
}

const todo = PIECES.filter(([id]) => !only || only.has(id));
let stop = false;
const CONC = 3;
let next = 0;
await Promise.all(Array.from({ length: CONC }, async () => {
  while (!stop && next < todo.length) {
    const p = todo[next++];
    try { await piece(p); } catch (e) { log(p[0], `FAILED: ${e.message}`); if (e.stop) stop = true; }
  }
}));
const done = PIECES.filter(([id]) => state[id]?.done).length;
const credits = PIECES.reduce((a, [id]) => a + (state[id]?.consumed ?? 0), 0);
console.log(`DONE ${done}/${PIECES.length} pieces; credits reported ${credits}${stop ? '; stopped: insufficient credit' : ''}`);
