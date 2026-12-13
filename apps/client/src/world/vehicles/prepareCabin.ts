import * as THREE from 'three';

// The loaded scene is shared by every traffic, convoy and player instance.
const prepared = new WeakSet<THREE.Object3D>();
type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

const cabinWindows: Record<string, string[]> = {
  m3_e36: ['Windows'],
  gr_corolla_2023: ['glass'],
  w201_1982: ['EXT_Glass', 'INT_Glass_Refl'],
  firebird_1970: ['d_glass'],
  supra_1987: ['Translucent_Glass_Gray'],
  century_1997: ['Matte__E5000000', 'Matte__B2000000'],
};

// The Supra has a second opaque black shell immediately behind the glazing.
// Test triangle centres against the actual panes, leaving pillars and trim intact.
function clearBacking(body: Part, glass: Part) {
  const panes: THREE.Triangle[] = [];
  function triangles(mesh: Part, visit: (tri: THREE.Triangle, i: number) => void) {
    const { index, attributes } = mesh.geometry;
    if (!index) return;
    const tri = new THREE.Triangle();
    for (let i = 0; i < index.count; i += 3) {
      tri.a.fromBufferAttribute(attributes.position, index.getX(i)).applyMatrix4(mesh.matrixWorld);
      tri.b.fromBufferAttribute(attributes.position, index.getX(i+1)).applyMatrix4(mesh.matrixWorld);
      tri.c.fromBufferAttribute(attributes.position, index.getX(i+2)).applyMatrix4(mesh.matrixWorld);
      visit(tri, i);
    }
  }
  triangles(glass, tri => panes.push(tri.clone()));
  const { index, attributes } = body.geometry;
  if (!index || !attributes.color) return;
  const centre = new THREE.Vector3(), closest = new THREE.Vector3();
  const keep: number[] = [];
  triangles(body, (tri, i) => {
    tri.getMidpoint(centre);
    if (centre.y > 0.75 && attributes.color.getX(index.getX(i)) < 0.015 &&
        panes.some(p => p.closestPointToPoint(centre, closest).distanceToSquared(centre) < 0.025 ** 2)) return;
    keep.push(index.getX(i), index.getX(i+1), index.getX(i+2));
  });
  body.geometry.setIndex(keep);
}

export function prepareCabin(scene: THREE.Object3D, type: string) {
  if (prepared.has(scene)) return;
  prepared.add(scene);
  scene.updateMatrixWorld(true);
  const parts = new Map<string, Part>();
  scene.traverse(o => {
    const mesh = o as Part;
    if (!mesh.isMesh || !mesh.material?.isMeshStandardMaterial) return;
    const mat = mesh.material;
    if (mesh.parent?.name === 'body') parts.set(mat.name, mesh);
    if (mat.transparent && cabinWindows[type]?.includes(mat.name)) {
      mat.opacity = Math.min(mat.opacity, 0.18);
      mat.depthWrite = false;
      mat.color.set('#627786');
      mat.metalness = 0.05;
      mat.envMapIntensity = 0.45;
    }
  });
  if (type === 'supra_1987') {
    const shell = parts.get('merged_0_4_true'), pane = parts.get('Translucent_Glass_Gray');
    if (shell && pane) clearBacking(shell, pane);
  }
  // The BMW's black upholstery shares a vertex-colour buffer with its paint.
  const seats = type === 'm3_e36' && parts.get('merged_4_2_true');
  if (seats) {
    const { position, color } = seats.geometry.attributes;
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(seats.matrixWorld);
      if (Math.abs(p.x) < 0.64 && p.y > 0.32 && p.y < 1.18 && p.z > -1.45 && p.z < 0.32 && color.getX(i) < 0.01)
        color.setXYZ(i, 0.24, 0.20, 0.16);
    }
    color.needsUpdate = true;
  }
}

// Small distant panels can have opposing normals after simplification. Use
// the car's rounded envelope for a stable highlight across adjacent panels.
export function prepareDistantCar(scene: THREE.Object3D, type: string) {
  if (!['century_1997', 'supra_1987', 'w201_1982'].includes(type)) return;
  if (prepared.has(scene)) return;
  prepared.add(scene);
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const centre = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const p = new THREE.Vector3();
  scene.traverse(o => {
    const mesh = o as Part;
    if (!mesh.isMesh) return;
    const { position, normal, color } = mesh.geometry.attributes;
    if (!normal) return;
    const inverse = mesh.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).sub(centre).divide(size);
      p.set(p.x ** 3, p.y ** 3, p.z ** 3).normalize().applyQuaternion(inverse);
      if (type === 'w201_1982' && color && color.getX(i) > 0.4 && Math.abs(color.getX(i) - color.getZ(i)) < 0.08)
        color.setXYZ(i, 0.19, 0.19, 0.19);
      normal.setXYZ(i, p.x, p.y, p.z);
    }
    if (color) color.needsUpdate = true;
    normal.needsUpdate = true;
    mesh.material.roughness = 0.78;
  });
}
