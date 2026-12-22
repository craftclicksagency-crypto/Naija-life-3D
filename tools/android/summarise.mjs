/** Prints a device report in short form: node tools/android/summarise.mjs <report.json> */
import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), line = (n, s) => console.log(n.padEnd(34), `${s.seconds}s  ${s.avgFps} fps  p50 ${s.p50}  p95 ${s.p95}  p99 ${s.p99}  max ${s.maxMs} ms  within 30fps ${s.pctWithin30fps}%  >250ms ${s.over250ms}  >1s ${s.over1s}`);
console.log(r.session, '\n', JSON.stringify(r.device)); console.log('closed normally', r.closedNormally, 'minutes', r.minutes, 'context lost', r.contextLost);
line('OVERALL (after loading)', r.overall); for (const [k, v] of Object.entries(r.byActivity)) line(k, v);
line('touch -> code', r.touchDelayMs.handler); line('touch -> frame', r.touchDelayMs.frame);
console.log('scene', JSON.stringify(r.sceneMaximums)); console.log('marks\n ', r.marks.map((m) => `${m.at}s ${m.name}`).join('\n  '));
console.log('freezes', r.freezes.length); for (const f of [...r.freezes].sort((a, b) => b.ms - a.ms).slice(0, 25)) console.log(`  ${f.at}s ${f.ms}ms ${f.where} (${f.x},${f.z}) shaders ${f.shaders} tex ${f.textures} geo ${f.geometries} ${f.loaded.join(' ')}`);
const m = r.memory; console.log('memory first/mid/last', [m[0], m[m.length >> 1], m.at(-1)].map((x) => JSON.stringify(x)).join('\n  ')); console.log('errors', r.errors.slice(0, 10));
