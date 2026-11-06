/**
 * The user's reference GLB ("Niger Life building 001.glb", dev copy): byte-identical to the
 * original and inspected as supplied (apps/client/src/world/wuse2/geo/glbFile.ts). Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { parseGlb } from '../../apps/client/src/world/wuse2/geo/glbFile.ts';

const raw = fs.readFileSync(new URL('../../apps/client/src/world/wuse2/geo/models/niger-life-building-001.glb', import.meta.url));
/** SHA-256 of the user's original file (Documents/Niger Life building 001.glb), recorded at copy time. */
const ORIGINAL_SHA256 = 'f8580136fee60572856450a5505c274a14796c73dab3ceee5c56e93c6452c13d';

test('GLB: dev copy byte-identical to the original; 31 meshes, 6 flat materials, no textures', () => {
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), ORIGINAL_SHA256);
  const glb = parseGlb(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  assert.equal(glb.meshes, 31);
  assert.equal(glb.nodes, 32);
  assert.deepEqual(glb.materials, ['proxy_mat_roof', 'proxy_mat_stone', 'proxy_mat_grey', 'proxy_mat_general_reflective', 'proxy_mat_yellow', 'proxy_mat_white']);
  assert.equal(glb.images, 0);
  assert.equal(glb.textures, 0);
  const tris = [...glb.modules.values()].reduce((s, g) => s + g.prims.reduce((a, p) => a + p.index.length / 3, 0), 0);
  assert.equal(tris, 32548);
});
