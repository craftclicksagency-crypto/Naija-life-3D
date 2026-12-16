/**
 * Builds the estate roads' surface mesh off the main thread (estateRoadMesh.ts) and posts it back as
 * typed arrays (transferred): positions, flat normals and UVs per material key.
 */
import { buildEstateRoadMesh, type MeshKey } from './estateRoadMesh';

export interface EstateRoadMeshMessage {
  ms: number;
  meshes: { key: MeshKey; positions: Float32Array; normals: Float32Array; uvs: Float32Array }[];
}

self.onmessage = () => {
  const t0 = performance.now();
  const meshes: EstateRoadMeshMessage['meshes'] = [];
  for (const [key, m] of buildEstateRoadMesh()) {
    const positions = new Float32Array(m.positions);
    const normals = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 9) {
      const ax = positions[i + 3] - positions[i], ay = positions[i + 4] - positions[i + 1], az = positions[i + 5] - positions[i + 2];
      const bx = positions[i + 6] - positions[i], by = positions[i + 7] - positions[i + 1], bz = positions[i + 8] - positions[i + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const L = Math.hypot(nx, ny, nz) || 1;
      nx /= L; ny /= L; nz /= L;
      for (let v = 0; v < 3; v++) normals.set([nx, ny, nz], i + v * 3);
    }
    meshes.push({ key, positions, normals, uvs: new Float32Array(m.uvs) });
  }
  const msg: EstateRoadMeshMessage = { ms: performance.now() - t0, meshes };
  (self as unknown as Worker).postMessage(msg, meshes.flatMap((m) => [m.positions.buffer, m.normals.buffer, m.uvs.buffer]));
};
