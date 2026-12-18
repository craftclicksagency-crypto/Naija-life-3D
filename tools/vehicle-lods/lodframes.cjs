// Analyse frames.json from lodgame.spec.ts (node tools/vehicle-lods/lodframes.cjs <frames.json>...). Level thresholds as lodSelect.ts: LOD_PX [70, 30, 13], band 1.15, dwell 0.5 s.
const fs = require('fs');
const PX = [70, 30, 13], BAND = 1.15;
const plain = (px) => (px > PX[0] ? 0 : px > PX[1] ? 1 : px > PX[2] ? 2 : 3);
const nearBoundary = (px) => PX.some((b) => px > b / BAND && px < b * BAND);
for (const file of process.argv.slice(2)) {
  const { frames, errors } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cars = new Map();
  for (const [ms, , list] of frames) for (const [key, shown, d, px, want, meshes, off, cam, hiddenObjects, anc, type] of list) {
    if (!cars.has(key)) cars.set(key, []);
    cars.get(key).push({ ms, shown, d, px, want, meshes, off, cam, anc: anc ?? 0, type: type ?? null });
  }
  console.log(`${file.split(/[\\/]/).slice(-2).join('/')}: ${frames.length} frames over ${((frames.at(-1)[0] - frames[0][0]) / 1000).toFixed(1)} s, page errors ${errors.length}`);
  const spawns = {};
  for (const [key, f] of cars) {
    let spawnAt = null, prevType;
    for (const [i, x] of f.entries()) {
      if (i === 0 || x.type !== prevType) {
        // a car already on screen in the first frame of the recording is not a spawn we saw happen
        spawnAt = i === 0 && x.ms === frames[0][0] ? null : { ms: x.ms, type: x.type };
        prevType = x.type;
      }
      if (spawnAt && x.meshes > 0) { (spawns[spawnAt.type] ??= []).push(x.ms - spawnAt.ms); spawnAt = null; }
    }
    if (spawnAt) (spawns[spawnAt.type] ??= []).push(`never (>${f.at(-1).ms - spawnAt.ms} ms)`);
  }
  for (const [type, d] of Object.entries(spawns)) console.log(`  spawn → first visible frame, ${type}: ${d.join(', ')} ms`);
  for (const [key, f] of cars) {
    let ancHidden = 0, offFrames = 0, farLevel = 0, wrongLong = 0, switches = 0, minGap = Infinity, lastSwitch = null, wrongSince = null, noMesh = 0, maxWrongMs = 0;
    let prevShown = f[0].shown;
    const levelsSeen = {};
    for (const x of f) {
      levelsSeen[x.shown] = (levelsSeen[x.shown] ?? 0) + 1;
      if (x.off > 10) offFrames++;
      if (x.meshes === 0) noMesh++;
      if (x.anc > 0) ancHidden++;
      if (x.shown !== prevShown) { switches++; if (lastSwitch !== null) minGap = Math.min(minGap, x.ms - lastSwitch); lastSwitch = x.ms; prevShown = x.shown; }
      if (x.px == null || x.shown == null || x.shown === 'full') { wrongSince = null; continue; }
      const L = plain(x.px);
      if (Math.abs(L - x.shown) >= 2) farLevel++;
      if (L !== x.shown && !nearBoundary(x.px)) { wrongSince ??= x.ms; maxWrongMs = Math.max(maxWrongMs, x.ms - wrongSince); if (x.ms - wrongSince > 800) wrongLong++; }
      else wrongSince = null;
    }
    const ds = f.filter((x) => x.d != null).map((x) => x.d);
    console.log(`  ${key.padEnd(20)} ${String(f.at(-1).type ?? '').padEnd(14)} frames ${f.length}, levels ${JSON.stringify(levelsSeen)}, distance ${Math.min(...ds)}–${Math.max(...ds)} m | drawn away from car: ${offFrames} | no visible mesh: ${noMesh} (hidden by an ancestor: ${ancHidden}) | 2+ levels off: ${farLevel} | off >0.8 s: ${wrongLong} (longest ${maxWrongMs} ms) | switches ${switches}, shortest gap ${minGap === Infinity ? '-' : minGap + ' ms'}`);
  }
}
