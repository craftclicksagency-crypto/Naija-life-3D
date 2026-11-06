/**
 * Minimal binary glTF (GLB 2.0) reader for inspecting the user's reference building GLB in Node
 * tests and tools (counts, materials, textures, node meshes). Pure, no three.js. The viewer
 * displays the GLB itself with three.js GLTFLoader, unmodified.
 */
type V3 = [number, number, number];

export interface GlbPrimitive { material: string; position: Float32Array; normal: Float32Array; index: Uint32Array }
export interface GlbModule { name: string; prims: GlbPrimitive[]; min: V3; max: V3 }
export interface GlbInfo { modules: Map<string, GlbModule>; materials: string[]; images: number; textures: number; meshes: number; nodes: number; generator: string }

/** Minimal binary glTF (GLB 2.0) reader: node meshes in their own coordinates, by node name. */
export function parseGlb(buf: ArrayBuffer): GlbInfo {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen + 8;
  const read = (i: number) => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type as string]!;
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const stride = bv.byteStride ?? comps * size;
    const off = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = a.componentType === 5126 ? new Float32Array(a.count * comps) : new Uint32Array(a.count * comps);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < comps; c++) {
      const p = off + k * stride + c * size;
      out[k * comps + c] = a.componentType === 5126 ? dv.getFloat32(p, true) : a.componentType === 5125 ? dv.getUint32(p, true) : a.componentType === 5123 ? dv.getUint16(p, true) : dv.getUint8(p);
    }
    return out;
  };
  const modules = new Map<string, GlbModule>();
  for (const node of json.nodes as { name: string; mesh?: number }[]) {
    if (node.mesh == null) continue;
    const prims: GlbPrimitive[] = [];
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const p of json.meshes[node.mesh].primitives) {
      const position = read(p.attributes.POSITION) as Float32Array;
      const normal = read(p.attributes.NORMAL) as Float32Array;
      const index = p.indices != null ? (read(p.indices) as Uint32Array) : Uint32Array.from({ length: position.length / 3 }, (_, k) => k);
      for (let k = 0; k < position.length; k += 3) for (let c = 0; c < 3; c++) { min[c] = Math.min(min[c], position[k + c]); max[c] = Math.max(max[c], position[k + c]); }
      prims.push({ material: json.materials[p.material].name, position, normal, index });
    }
    modules.set(node.name, { name: node.name, prims, min, max });
  }
  return {
    modules, materials: (json.materials ?? []).map((m: { name: string }) => m.name), images: (json.images ?? []).length, textures: (json.textures ?? []).length,
    meshes: (json.meshes ?? []).length, nodes: (json.nodes ?? []).length, generator: json.asset?.generator ?? '',
  };
}
