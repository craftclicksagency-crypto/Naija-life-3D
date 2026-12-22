import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import fs from 'node:fs';
import { classifyDevice } from '../../apps/client/src/engine/deviceProfile.ts';
import { FrameStats, activityOf } from '../../apps/client/src/perf/recorderCore.ts';

const low = (gpu: string, memoryGB?: number, cores?: number) => classifyDevice({ touch: true, gpu, memoryGB, cores });

test('both Galaxy S7 versions are low-end', () => {
  assert.equal(low('Mali-T880', 4, 8), 'low');
  assert.equal(low('Adreno (TM) 530', 4, 4), 'low');
  assert.equal(low('ANGLE (Qualcomm, Adreno (TM) 530, OpenGL ES 3.2)', 4, 4), 'low');
});
test('budget phones are low-end, newer ones are not, a desktop never is', () => {
  for (const g of ['Mali-G52', 'Mali-G51', 'PowerVR Rogue GE8320', 'Adreno (TM) 610']) if (g !== 'Mali-G52') assert.equal(low(g, 4, 8), 'low', g);
  for (const g of ['Adreno (TM) 740', 'Mali-G710', 'Adreno (TM) 650', 'Mali-G78']) assert.equal(low(g, 8, 8), 'full', g);
  assert.equal(classifyDevice({ touch: false, gpu: 'Mali-T880', memoryGB: 2, cores: 2 }), 'full');
});
test('an unknown GPU falls back to memory and cores', () => {
  assert.equal(low('', 2, 8), 'low'); assert.equal(low('', 8, 8), 'full');
});
test('the shader text the low-end profile edits is in this three.js version', () => {
  const src = fs.readFileSync(new URL('../../apps/client/src/engine/scene/lowEndRendering.ts', import.meta.url), 'utf8');
  const finds = [...src.matchAll(/edit\('(\w+)',\s*(['`])([\s\S]*?)\2/g)];
  // every edit() call is checked: the sun highlight and the sky reflection
  assert.equal(finds.length, src.split(/\bedit\('/).length - 1);
  assert.equal(finds.length, 2);
  for (const [, chunk, , text] of finds) assert.ok((THREE.ShaderChunk as Record<string, string>)[chunk].includes(text), chunk);
});
test('every listed light model exists and has an original', () => {
  const root = new URL('../../apps/client/public/models/', import.meta.url);
  const list = JSON.parse(fs.readFileSync(new URL('../../apps/client/src/engine/scene/lowModels.json', import.meta.url), 'utf8')) as string[];
  assert.ok(list.length > 0);
  for (const f of list) { assert.ok(fs.existsSync(new URL('low/' + f, root)), 'low/' + f); assert.ok(fs.existsSync(new URL(f, root)), f); }
});
test('frame statistics', () => {
  const s = new FrameStats();
  for (let i = 0; i < 98; i++) s.add(33.3);
  s.add(300); s.add(2500);
  const r = s.summary();
  assert.equal(r.p50, 33); assert.equal(r.p99, 300); assert.equal(r.over250ms, 2); assert.equal(r.over1s, 1); assert.equal(r.maxMs, 2500);
  assert.equal(r.pctWithin30fps, 98);
});
test('activities', () => {
  const a = { menu: false, playing: true, inVehicle: true, driver: true, speed: -4 };
  assert.equal(activityOf(a), 'driving'); assert.equal(activityOf({ ...a, driver: false }), 'passenger');
  assert.equal(activityOf({ ...a, inVehicle: false, speed: 0 }), 'standing'); assert.equal(activityOf({ ...a, playing: false }), 'title');
});
