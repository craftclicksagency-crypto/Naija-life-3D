/**
 * Verifies an optimised character GLB against its source.
 *
 * Usage:
 *   npm run verify:character -- <source.glb> <optimised.glb>
 *
 * Checks that vertex data, skin weights, joint lists and inverse bind matrices
 * are bit-identical, that every animation channel still targets the same joint
 * and samples to the same value, and that material slots are still populated.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const [, , srcPath, optPath] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const [src, opt] = await Promise.all([io.read(srcPath), io.read(optPath)]);
let failures = 0;
const check = (ok, label) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};
const sameArray = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);

// Geometry + skin attributes
const prims = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const [sp, op] = [prims(src), prims(opt)];
check(sp.length === op.length, `primitive count ${sp.length} -> ${op.length}`);
sp.forEach((p, i) => {
  for (const sem of p.listSemantics()) {
    const a = p.getAttribute(sem)?.getArray();
    const b = op[i]?.getAttribute(sem)?.getArray();
    check(sameArray(a, b), `primitive ${i} ${sem} identical (${a?.length} values)`);
  }
  check(sameArray(p.getIndices()?.getArray(), op[i]?.getIndices()?.getArray()), `primitive ${i} indices identical`);
});

// Skeleton
const [ss, os] = [src.getRoot().listSkins(), opt.getRoot().listSkins()];
ss.forEach((s, i) => {
  const names = (sk) => sk.listJoints().map((j) => j.getName());
  check(sameArray(names(s), names(os[i])), `skin ${i} joints identical (${s.listJoints().length})`);
  check(sameArray(s.getInverseBindMatrices()?.getArray(), os[i]?.getInverseBindMatrices()?.getArray()), `skin ${i} inverse bind matrices identical`);
});

// Animation: sample each channel at 60 Hz and compare.
function sample(sampler, t) {
  const times = sampler.getInput().getArray();
  const values = sampler.getOutput().getArray();
  const n = values.length / times.length;
  let i = 0;
  while (i < times.length - 1 && times[i + 1] <= t) i++;
  const out = values.slice(i * n, i * n + n);
  if (sampler.getInterpolation() === 'LINEAR' && i < times.length - 1 && t > times[i]) {
    const k = (t - times[i]) / (times[i + 1] - times[i]);
    for (let c = 0; c < n; c++) out[c] = out[c] + (values[(i + 1) * n + c] - out[c]) * k;
  }
  return out;
}
const [sa, oa] = [src.getRoot().listAnimations(), opt.getRoot().listAnimations()];
check(sa.length === oa.length, `animation count ${sa.length} -> ${oa.length}`);
sa.forEach((anim, ai) => {
  const other = oa[ai];
  const key = (c) => `${c.getTargetNode()?.getName()}.${c.getTargetPath()}`;
  const otherChannels = new Map(other.listChannels().map((c) => [key(c), c]));
  let maxErr = 0;
  let missing = 0;
  let duration = 0;
  for (const ch of anim.listChannels()) {
    const times = ch.getSampler().getInput().getArray();
    duration = Math.max(duration, times[times.length - 1]);
  }
  for (const ch of anim.listChannels()) {
    const o = otherChannels.get(key(ch));
    if (!o) { missing++; continue; }
    for (let t = 0; t <= duration + 1e-6; t += 1 / 60) {
      const a = sample(ch.getSampler(), t);
      const b = sample(o.getSampler(), t);
      for (let c = 0; c < a.length; c++) maxErr = Math.max(maxErr, Math.abs(a[c] - b[c]));
    }
  }
  check(other.getName() === anim.getName() && missing === 0 && maxErr < 1e-3,
    `clip ${ai} "${anim.getName()}" channels ${anim.listChannels().length}, missing ${missing}, max sample error ${maxErr.toExponential(2)}`);
});

// Materials
src.getRoot().listMaterials().forEach((m, i) => {
  const o = opt.getRoot().listMaterials()[i];
  const slots = (mat) => [!!mat.getBaseColorTexture(), !!mat.getNormalTexture(), !!mat.getMetallicRoughnessTexture(), mat.getMetallicFactor(), mat.getRoughnessFactor(), mat.getDoubleSided()];
  check(sameArray(slots(m), slots(o)), `material ${i} "${m.getName()}" slots and factors preserved`);
});

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
