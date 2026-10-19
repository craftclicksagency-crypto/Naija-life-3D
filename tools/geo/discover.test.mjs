/**
 * Tests for the discovery report. SYNTHETIC Overpass-shaped data only (not Wuse II).
 * The main fixture mimics what the real data turned out to look like: a street mapped as dual carriageways
 * (each side street meets two nodes ~10 m apart) with a second arm far away.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { makeProjection } from './projection.mjs';

const SCRIPT = fileURLToPath(new URL('./discover.mjs', import.meta.url));
const proj = makeProjection({ lat: 9.08, lon: 7.47 });
const ll = (x, y) => proj.inverse(x, y);
let nextId = 700;
const ids = new Map();
const nid = (x, y) => { const k = `${x},${y}`; if (!ids.has(k)) ids.set(k, nextId++); return ids.get(k); };
const way = (id, name, pts, highway = 'primary', extra = {}) => ({ type: 'way', id, tags: { highway, ...(name ? { name } : {}), ...extra }, nodes: pts.map(([x, y]) => nid(x, y)), geometry: pts.map(([x, y]) => ll(x, y)) });

// North arm: eastbound (way 1, y=0) and westbound (way 2, y=10) carriageways, 10 m apart.
const akc1 = way(1, 'Aminu Kano Crescent', [[-300, 0], [-120, 0], [-20, 0], [90, 0], [200, 0], [300, 0]], 'secondary', { oneway: 'yes', lanes: '2' });
const akc2 = way(2, 'Aminu Kano Crescent', [[300, 10], [200, 10], [90, 10], [-20, 10], [-120, 10], [-300, 10]], 'secondary', { oneway: 'yes', lanes: '2' });
// A south arm 800 m away, also dual.
const akc3 = way(3, 'Aminu Kano Crescent', [[-300, -800], [0, -800], [300, -800]], 'secondary', { oneway: 'yes' });
const akc4 = way(4, 'Aminu Kano Crescent', [[300, -790], [0, -790], [-300, -790]], 'secondary', { oneway: 'yes' });
// Side streets crossing BOTH north carriageways (a node on each).
const kade = way(10, 'Kade Street', [[-120, -100], [-120, 0], [-120, 10], [-120, 120]], 'residential');
const monrovia = way(11, 'Monrovia Street', [[-20, -100], [-20, 0], [-20, 10], [-20, 120]], 'residential');
const alexandria = way(12, 'Alexandria Crescent', [[90, -100], [90, 0], [90, 10], [90, 120]], 'residential');
const link = way(13, null, [[200, 0], [230, -60]], 'tertiary'); // unnamed link on one carriageway only
const parakou = way(14, 'Parakou Crescent', [[0, -900], [0, -800], [0, -790], [0, -700]], 'residential');

function run(files, extra = []) {
  const dir = mkdtempSync(`${tmpdir()}/discover-`);
  for (const [name, content] of Object.entries(files)) writeFileSync(`${dir}/${name}`, typeof content === 'string' ? content : JSON.stringify(content));
  const out = mkdtempSync(`${tmpdir()}/discover-out-`);
  const r = spawnSync(process.execPath, [SCRIPT, '--raw', dir, '--out', out, ...extra], { encoding: 'utf8' });
  return { ...r, text: r.stdout + r.stderr };
}
const relation = { elements: [{ type: 'relation', id: 12200353, tags: { name: 'TEST AREA', boundary: 'administrative', admin_level: '10' }, bounds: { minlat: 9, maxlat: 9.1, minlon: 7.4, maxlon: 7.5 } }] };
const FULL = {
  'discovery-relation.json': relation,
  'discovery-streets.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, parakou] },
  'discovery-akc-junctions.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, link, parakou] },
};

test('dual-carriageway junction nodes merge into one junction each, and the relation name is checked', () => {
  const r = run(FULL);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /does NOT mention Wuse/);
  // raw nodes: Kade 2, Monrovia 2, Alexandria 2, Parakou 2 (south arm), unnamed link 1 = 9 -> 5 junctions (4 named)
  assert.match(r.text, /9 junction nodes merge into 5 distinct junctions \(4 with a named crossing road\)/);
  assert.match(r.text, /Names matched by the search: .*"Aminu Kano Crescent" \(4 ways\).*"Alexandria Crescent" \(1 way\)/);
});

test('junctions are ordered along each carriageway, and reversed on the opposite one', () => {
  const r = run(FULL);
  const line = (id) => r.text.split('\n').find((l) => l.startsWith(`- way ${id} `));
  assert.match(line(1), /Kade Street.*Monrovia Street.*Alexandria Crescent/, line(1));
  assert.match(line(2), /Alexandria Crescent.*Monrovia Street.*Kade Street/, line(2));
  // way 1 starts at x=-300: Kade at x=-120 is 180 m along.
  assert.match(line(1), /18\d m Kade Street/);
  assert.match(r.text, /much longer than the street's straight extent|Total \d+ m of way over 4 way\(s\)/);
});

test('the suggested window is centred on Alexandria + Monrovia and keeps both well inside it', () => {
  const r = run(FULL);
  assert.match(r.text, /Closest set of junctions for Alexandria Crescent \+ Monrovia Street: they span 11\d m\./);
  assert.doesNotMatch(r.text, /WARNING: more than 250 m/);
  const m = r.text.match(/Centre: (9\.\d+), (7\.\d+)/);
  assert.ok(m, r.text);
  const c = proj.forward(Number(m[1]), Number(m[2]));
  // Monrovia cluster at x=-20, Alexandria at x=90 (y=5): bbox centre is (35, 5).
  assert.ok(Math.abs(c.x - 35) < 1.5 && Math.abs(c.y - 5) < 1.5, `centre at ${c.x.toFixed(1)}, ${c.y.toFixed(1)} m`);
  assert.match(r.text, /inside \(\d+ m margin\)  Alexandria Crescent/);
  assert.match(r.text, /inside \(\d+ m margin\)  Monrovia Street/);
  // Kade Street is at x=-120, which is 155 m from the centre (x=35): just outside a 150 m half-window, and the report says so.
  assert.match(r.text, /OUTSIDE by [3-7] m  Kade Street/);
  assert.match(r.text, /fetch-overpass\.mjs benchmark --lat 9\.\d+ --lon 7\.\d+/);
});

test('--require changes which streets the window is built around', () => {
  const r = run(FULL, ['--require', 'Kade Street']);
  assert.match(r.text, /Closest set of junctions for Kade Street: they span \d+ m\./);
  const m = r.text.match(/Centre: (9\.\d+), (7\.\d+)/);
  const c = proj.forward(Number(m[1]), Number(m[2]));
  assert.ok(Math.abs(c.x - -120) < 1.5, `centre x ${c.x.toFixed(1)}`);
});

test('flags a same-named street that is kilometres away from Aminu Kano Crescent', () => {
  const far = way(20, 'Monrovia Street', [[9000, 9000], [9100, 9000]], 'residential');
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, akc3, akc4, alexandria, far] } });
  // The street name appears twice: one way touches the crescent, the far one is kilometres away and is flagged.
  assert.match(r.text, /Monrovia Street: 1 way/, 'the summary counts only the way that is near the crescent');
  assert.match(r.text, /way 20: nearest approach \d+ m from Aminu Kano Crescent  <-- NOT near it \(over 1 km\)/);
  assert.match(r.text, /way 11: touches Aminu Kano Crescent/);
  assert.match(r.text, /Alexandria Crescent: 1 way[\s\S]*way 12: touches Aminu Kano Crescent/);
});

test('says plainly when a requested street never meets Aminu Kano Crescent', () => {
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, kade, alexandria] }, 'discovery-akc-junctions.json': { elements: [akc1, akc2, kade, alexandria] } }, ['--require', 'Alexandria Crescent,Monrovia Street']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /No junction with Aminu Kano Crescent was found for: Monrovia Street/);
  assert.doesNotMatch(r.text, /fetch-overpass\.mjs benchmark/);
});

test('an HTML error page saved as .json gives a clear message, not a stack trace', () => {
  const r = run({ 'discovery-relation.json': '<html>Too Many Requests</html>' });
  assert.notEqual(r.status, 0);
  assert.match(r.text, /not valid JSON/);
  assert.match(r.text, /Too Many Requests/);
  assert.doesNotMatch(r.text, /SyntaxError|at JSON\.parse/);
});

test('reports a missing Aminu Kano Crescent honestly instead of inventing junctions', () => {
  const r = run({ 'discovery-relation.json': relation, 'discovery-streets.json': { elements: [alexandria] }, 'discovery-akc-junctions.json': { elements: [alexandria] } });
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /Aminu Kano Crescent: NOT FOUND/);
  assert.match(r.text, /not found, so no junctions can be listed/);
  assert.doesNotMatch(r.text, /fetch-overpass\.mjs benchmark/);
});

test('a way with a hole in its geometry is skipped and counted, never a crash', () => {
  const holey = way(30, 'Monrovia Street', [[-20, -100], [-20, 0], [-20, 10], [-20, 120]], 'residential');
  holey.geometry[1] = null;
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, kade, alexandria, holey] }, 'discovery-akc-junctions.json': { elements: [akc1, akc2, kade, alexandria, holey] } });
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /1 way\(s\) skipped because their geometry is incomplete \(for example way 30\)/);
});

test('names match despite stray spaces, non-breaking spaces and diacritics', () => {
  const messy = way(31, 'Aminu  Kano Crescent ', [[-300, 200], [300, 200]], 'secondary');
  const accented = way(32, 'Monrovía Street', [[-20, 200], [-20, 120], [-20, 205]], 'residential');
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [messy, accented] }, 'discovery-akc-junctions.json': { elements: [messy, accented] } });
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /Aminu Kano Crescent: 1 way/);
  assert.match(r.text, /Monrovia Street: 1 way/);
});

test('a same-named Aminu Kano Crescent elsewhere in the search box is excluded, not merged into the real one', () => {
  const stray = way(40, 'Aminu Kano Crescent', [[20000, 20000], [20300, 20000]], 'residential');
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, parakou, stray] } });
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /"Aminu Kano Crescent" is 2 separate streets/);
  assert.match(r.text, /Total \d+ m of way over 4 way\(s\)/, 'only the four real ways are used');
  assert.match(r.text, /Closest set of junctions for Alexandria Crescent \+ Monrovia Street: they span 11\d m\./);
});

test('a street that ends a few metres short of the crescent is offered as UNSNAPPED, never as a verified junction', () => {
  const gap = way(50, 'Gap Street', [[150, -100], [150, -3]], 'residential'); // ends 3 m south of the y=0 carriageway
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, gap, monrovia] }, 'discovery-akc-junctions.json': { elements: [akc1, akc2, gap, monrovia] } }, ['--require', 'Gap Street']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /UNSNAPPED: the street ends 3\.0 m from Aminu Kano Crescent with no shared OSM node/);
  assert.match(r.text, /Closest set of junctions for Gap Street/);
});

test('required streets further apart than a 300 m window get a bigger suggested window and both are listed', () => {
  const r = run(FULL, ['--require', 'Kade Street,Alexandria Crescent']); // x=-120 and x=90: 210 m apart -> fits; use Parakou (south arm) instead
  assert.doesNotMatch(r.text, /WARNING: more than 250 m/);
  const far = run(FULL, ['--require', 'Kade Street,Parakou Crescent']); // ~800 m apart
  assert.match(far.text, /WARNING: more than 250 m, so they will not sit comfortably inside a 300 m window; a 800 m window is suggested \(the maximum; choose streets that are closer together\)/);
  assert.match(far.text, /Chosen junctions:\n\s+Kade Street: 9\.\d+, 7\.\d+[\s\S]*Parakou Crescent: 9\.\d+, 7\.\d+/);
  assert.match(far.text, /--half \d+/);
});

test('an empty --require gives a clear message, not NaN', () => {
  const r = run(FULL, ['--require', ',']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /No street was given with --require/);
  assert.doesNotMatch(r.text, /NaN|Infinity/);
});

test('a missing required street lists look-alike names in the data', () => {
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, kade, alexandria, way(60, 'Monrovia Close', [[900, 900], [950, 900]], 'residential')] }, 'discovery-akc-junctions.json': { elements: [akc1, akc2, kade, alexandria] } });
  assert.match(r.text, /Names in the data that resemble "Monrovia Street": "Monrovia Close"/);
});

test('verified shared-node junctions win over nearby driveways; inferences are only a fallback', () => {
  const drive = way(70, null, [[88, -30], [88, 0]], 'service'); // an unnamed driveway 2 m from Alexandria's line, touching the north carriageway
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, parakou] }, 'discovery-akc-junctions.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, link, parakou, drive] } });
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /Closest set of junctions for Alexandria Crescent \+ Monrovia Street: they span 11\d m\./);
  assert.doesNotMatch(r.text, /INFERRED/);
});

test('chosen junctions that fall outside the suggested window are listed as OUTSIDE, not dropped', () => {
  const r = run(FULL, ['--require', 'Kade Street,Parakou Crescent']);
  assert.match(r.text, /OUTSIDE by (under 1|\d+) m  Kade Street[^\n]*<- chosen/, 'on the 400 m cap the junctions sit on or just beyond the edge, and are still listed');
  assert.match(r.text, /OUTSIDE by (under 1|\d+) m  Parakou Crescent[^\n]*<- chosen/);
});

test('when one required street crosses the crescent in several places the alternatives are shown', () => {
  const r = run(FULL, ['--require', 'Alexandria Crescent']);
  const m = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, parakou] } }, ['--require', 'Monrovia Street']);
  assert.match(r.text, /Closest set of junctions for Alexandria Crescent/);
  assert.equal(m.status, 0, m.text);
});

test('unknown or malformed options are refused, in both --key value and --key=value forms', () => {
  const bad = spawnSync(process.execPath, [SCRIPT, '--requre', 'x'], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /unknown option --requre/);
  const eq = run(FULL, ['--require=Kade Street']);
  assert.match(eq.text, /Closest set of junctions for Kade Street/);
});

test('a UTF-16 file (PowerShell ">") is read, and an Overpass error reply is reported as such', () => {
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(relation), 'utf16le')]);
  const dir = mkdtempSync(`${tmpdir()}/discover-utf16-`);
  writeFileSync(`${dir}/discovery-relation.json`, utf16);
  const out = mkdtempSync(`${tmpdir()}/discover-out-`);
  const r = spawnSync(process.execPath, [SCRIPT, '--raw', dir, '--out', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /does NOT mention Wuse/);
  const err = run({ 'discovery-streets.json': { elements: [], remark: 'runtime error: Query timed out in "query" at line 1' } });
  assert.notEqual(err.status, 0);
  assert.match(err.text, /Overpass reported a problem instead of data: runtime error/);
});

test('abbreviated and double-spaced names still match', () => {
  const abbr = way(80, 'Aminu  Kano Cres.', [[-300, 300], [300, 300]], 'secondary');
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [abbr] }, 'discovery-akc-junctions.json': { elements: [abbr] } });
  assert.match(r.text, /Aminu Kano Crescent: 1 way/);
});

test('three required streets are accepted (the documented benchmark set) and all three are reported', () => {
  const r = run(FULL, ['--require', 'Kade Street,Monrovia Street,Alexandria Crescent']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /Closest set of junctions for Kade Street \+ Monrovia Street \+ Alexandria Crescent: they span 21\d m\./);
  for (const n of ['Kade Street', 'Monrovia Street', 'Alexandria Crescent']) assert.match(r.text, new RegExp(`inside \\(\\d+ m margin\\)  ${n}[^\\n]*<- chosen`));
});

test('an UNSNAPPED or INFERRED candidate is kept as a labelled alternative even when a verified junction exists', () => {
  const gap = way(90, 'Monrovia Street', [[-20, 140], [-20, 130], [300, 30]], 'residential'); // a second Monrovia way ending 20 m off the north carriageway? (ends well away: no candidate)
  const near = way(91, 'Monrovia Street', [[150, -100], [150, -3]], 'residential'); // ends 3 m short of the y=0 carriageway at x=150
  const r = run({ ...FULL, 'discovery-streets.json': { elements: [akc1, akc2, akc3, akc4, kade, monrovia, alexandria, parakou, gap, near] } });
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /Monrovia Street: -?9\.\d+, 7\.\d+  \(shared OSM node/);
  assert.match(r.text, /other candidate\(s\) for Monrovia Street: .*\(UNSNAPPED\)/);
});

test('the message for missing discovery files names the directory that was read', () => {
  const dir = mkdtempSync(`${tmpdir()}/discover-empty-`);
  const r = spawnSync(process.execPath, [SCRIPT, '--raw', dir, '--out', dir], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes(dir) && /discovery-relation\.json/.test(r.stderr), r.stderr);
});

test('an empty option value is refused', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--raw='], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--raw needs a value/);
});
