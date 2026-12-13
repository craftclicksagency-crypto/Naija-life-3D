/**
 * Produce two mobile-ready levels of detail of each uploaded vehicle.
 * Each face of the simplified source belongs to the body or an original wheel.
 * No replacement rims, deletion of the tyre region, or material repainting.
 *
 * Usage: node tools/asset-pipeline/rig-city-fleet.mjs [model IDs]
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { compactPrimitive, meshopt, prune, simplify, textureCompress, transformMesh } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { io, loadNormalised, countTris } from './vehicle-lib.mjs';
import { detectParts } from './vehicle-detect.mjs';

const publicDir = 'apps/client/public';
const manifestPath = process.env.NAIJA_FLEET_MANIFEST ?? 'apps/client/src/world/vehicles/cityFleet.json';
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const fit = {
  bus_city: [[2.55, 0.94, .48, .30], [-1.43, 0.94, .465, .32]],
  star_limo: [[1.65, .85, .416, .31], [-1.35, .85, .42, .31]],
  sport_porsche: [[1.223, .777, .374, .349], [-1.24, .79, .39, .38]],
  car_two: [[1.65, .855, .42, .31], [-1.27, .855, .415, .31]],
  police_one: [[1.60, .87, .44, .30], [-1.32, .87, .445, .30]],
  patrol: [[1.486, .809, .369, .339], [-1.391, .812, .369, .327]],
  police_two: [[1.65, .795, .384, .30], [-1.246, .795, .387, .30]],
  bike_city: [[.788, -.051, .296, .218], [-.695, .016, .321, .259]],
  bike_sport: [[.733, 0, .302, .183], [-.724, 0, .313, .247]],
  city_jeep: [[1.65, .897, .452, .359], [-1.23, .893, .448, .359]],
  city_car: [[1.296, .751, .34, .32], [-1.36, .732, .346, .29]],
  puch: [[1.222, .825, .373, .328], [-1.183, .833, .38, .378]],
  sport_gt: [[1.25, .845, .373, .36], [-1.42, .855, .371, .35]],
  car_4k: [[1.527, .823, .377, .29], [-1.432, .825, .377, .29]],
  car_d: [[1.527, .823, .377, .29], [-1.432, .825, .377, .29]],
};

// Wheel axes in the source pose. The city bike was uploaded with its front fork at an angle.
const frontAxes = { bike_city: [1, -.23, -.25] };
const rearAxes = { bike_city: [1, -.13, .015] };
const detailedTarget = { bike_city: 126000, bike_sport: 126000, city_jeep: 142000, bus_city: 105000 };
const forkPivots = { bike_city: [0, .82, .537], bike_sport: [0, .80, .495] };

function wheelsFor(entry) {
  const bike = entry.id.startsWith('bike');
  return fit[entry.id].flatMap(([z, x, radius, width], axle) =>
    (bike ? [1] : [1, -1]).map(side => {
      const id = (axle === 0 ? 'F' : 'R') + (side > 0 ? 'L' : 'R');
      const axis = new Vector3(...((axle === 0 ? frontAxes : rearAxes)[entry.id] ?? [1, 0, 0])).normalize();
      const orientation = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), axis);
      const hub = [side * x, radius, z];
      return { id, hub, axis, orientation, radius, width };
    }));
}

function sourcePart(doc, primitive, indices, name, inverse) {
  const part = doc.createPrimitive().setMaterial(primitive.getMaterial());
  for (const semantic of primitive.listSemantics()) part.setAttribute(semantic, primitive.getAttribute(semantic).clone());
  part.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(doc.getRoot().listBuffers()[0]).setArray(Uint32Array.from(indices)));
  compactPrimitive(part);
  const mesh = doc.createMesh(name).addPrimitive(part);
  transformMesh(mesh, inverse.elements);
  return doc.createNode(name).setMesh(mesh);
}

/**
 * The source bikes have their fork and swingarm fused into the wheel meshes.
 * Turn the front tyre and fork together, and roll the original rims within the
 * rubber silhouette. This keeps the fused body seams out of the spinning parts.
 */
function bikePart(x, y, z, wheels, fork) {
  for (let index = 0; index < wheels.length; index++) {
    const { hub, axis, radius, width } = wheels[index];
    const dx = x - hub[0], dy = y - hub[1], dz = z - hub[2];
    const across = dx * axis.x + dy * axis.y + dz * axis.z;
    const radial = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - across * across));
    const front = index === 0;
    const rimRadius = radius * (front ? .76 : .74);
    const brace = front
      ? dy > -.045 && Math.abs(across) > .057 && dz < .076
      : dz > -.096 && Math.abs(dy) < .13 && Math.abs(across) > .062;
    if (radial < rimRadius && Math.abs(across) < (front ? .103 : .118) && !brace) return index;
    if (front && radial < radius * 1.10 && Math.abs(across) < width / 2 + .038) return 2;
  }
  // Let the lower fork and fender follow the front tyre around the actual head tube.
  const [hx, hy, hz] = wheels[0].hub;
  const t = (y - hy) / (fork[1] - hy);
  if (t > -.16 && t < .87) {
    const forkZ = hz + t * (fork[2] - hz);
    const forkX = hx + t * (fork[0] - hx);
    const clearance = t < .54 ? .16 : .103;
    if (Math.abs(x - forkX) < clearance && Math.abs(z - forkZ) < clearance) return 2;
  }
  return -1;
}

function partitionWheels(doc, entry) {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  const body = scene.listChildren().find(node => node.getMesh());
  if (!body || body.getMesh().listPrimitives().length !== 1) {
    throw new Error(entry.source + ' does not have the expected exterior primitive.');
  }
  body.setName('body');
  const primitive = body.getMesh().listPrimitives()[0];
  const positions = primitive.getAttribute('POSITION');
  const points = positions.getArray();
  const indices = primitive.getIndices().getArray();
  const expected = wheelsFor(entry);
  // Prefer actual detached tyre components where the source already contains them.
  const detected = expected.length === 4 ? detectParts(doc) : null;
  const useComponents = detected?.wheels.length === 4 && detected.report.wheels.every((wheel, i) =>
    wheel.tris > 50 && Math.abs(wheel.hub[2] - expected[i].hub[2]) < .23);
  const wheels = useComponents ? detected.wheels.map(wheel => ({
    ...wheel, axis: new Vector3(1, 0, 0), orientation: new Quaternion(),
  })) : expected;
  const componentLabels = useComponents ? detected.assign.get(primitive) : null;
  const labels = wheels.map(() => []);
  const fork = forkPivots[entry.id];
  const forkIndices = [];
  const bodyIndices = [];

  for (let i = 0; i < indices.length; i += 3) {
    if (componentLabels) {
      const label = componentLabels[i / 3];
      const target = label >= 0 && label < wheels.length ? labels[label] : bodyIndices;
      target.push(indices[i], indices[i + 1], indices[i + 2]);
      continue;
    }
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const x = (points[a] + points[b] + points[c]) / 3;
    const y = (points[a + 1] + points[b + 1] + points[c + 1]) / 3;
    const z = (points[a + 2] + points[b + 2] + points[c + 2]) / 3;
    if (fork) {
      const label = bikePart(x, y, z, wheels, fork);
      (label === 2 ? forkIndices : label < 0 ? bodyIndices : labels[label]).push(indices[i], indices[i + 1], indices[i + 2]);
      continue;
    }
    const wheelIndex = wheels.findIndex(({hub, radius, width, axis}) => {
      const dx = x - hub[0], dy = y - hub[1], dz = z - hub[2];
      if (Math.abs(dz) > radius * 1.11 || Math.abs(dy) > radius * 1.09) return false;
      const axial = dx * axis.x + dy * axis.y + dz * axis.z;
      const radialSq = dx * dx + dy * dy + dz * dz - axial * axial;
      // At the top of a tyre the fender can be only a few millimetres away.
      const radialLimit = radius * (dy > radius * .55 ? 1.017 : 1.064);
      return Math.abs(axial) <= width / 2 + .019 && radialSq <= radialLimit ** 2;
    });
    const target = wheelIndex < 0 ? bodyIndices : labels[wheelIndex];
    target.push(indices[i], indices[i + 1], indices[i + 2]);
  }

  const count = bodyIndices.length + forkIndices.length + labels.reduce((sum, group) => sum + group.length, 0);
  if (count !== indices.length) throw new Error('Incomplete partition for ' + entry.id);

  const steering = fork ? doc.createNode('steer_FL').setTranslation(fork) : null;
  if (steering) {
    steering.addChild(sourcePart(doc, primitive, forkIndices, 'front_fork_and_tyre',
      new Matrix4().makeTranslation(-fork[0], -fork[1], -fork[2])));
    scene.addChild(steering);
  }

  for (const [i, wheel] of wheels.entries()) {
    if (labels[i].length < 150) throw new Error('Could not locate the source wheel ' + entry.id + ' ' + wheel.id);
    const name = 'wheel_' + wheel.id;
    // Bake the original wheel into axle space. Reattaching this node preserves the original rest pose.
    const inverse = new Matrix4().compose(new Vector3(...wheel.hub), wheel.orientation, new Vector3(1, 1, 1)).invert();
    // Keep the hub separate from the mesh's quantization transform.
    const parent = steering && i === 0 ? steering : scene;
    const offset = steering && i === 0 ? wheel.hub.map((value, axis) => value - fork[axis]) : wheel.hub;
    const pivot = doc.createNode(name).setTranslation(offset).setRotation(wheel.orientation.toArray());
    pivot.addChild(sourcePart(doc, primitive, labels[i], 'rim_' + wheel.id, inverse));
    parent.addChild(pivot);
  }

  const min = positions.getMin([]), max = positions.getMax([]);
  primitive.getIndices().setArray(Uint32Array.from(bodyIndices));
  compactPrimitive(primitive);
  entry.size = { length: max[2] - min[2], width: max[0] - min[0], height: max[1] };
  entry.wheels = wheels.map(({id, hub, radius, width}) => ({id, hub, radius, width}));
  entry.wheelBase = wheels[0].hub[2] - wheels.at(-1).hub[2];
  entry.track = wheels.length === 2 ? 0 : wheels[0].hub[0] - wheels[1].hub[0];
}

function report(doc, file, sourceTriangles) {
  const root = doc.getRoot();
  const parts = root.listScenes()[0].listChildren();
  const partTriangles = {};
  let primitives = 0;
  for (const part of parts) {
    let triangles = 0;
    part.traverse(node => {
      for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
        primitives++;
        triangles += primitive.getIndices().getCount() / 3;
      }
    });
    partTriangles[part.getName()] = triangles;
  }
  return {
    file,
    MB: fs.statSync(publicDir + file).size / 1e6,
    triangles: countTris(doc),
    sourceTriangles,
    textures: root.listTextures().length,
    primitives,
    materials: root.listMaterials().length,
    partTriangles,
  };
}

const requested = process.argv.slice(2);
for (const id of requested) {
  if (!manifest[id]) throw new Error('Unknown vehicle ' + id);
}
for (const entry of Object.values(manifest).filter(item => !requested.length || requested.includes(item.id))) {
  const { doc } = await loadNormalised({srcPath: path.join(publicDir, 'models', 'vehicles', entry.source),
    front: '-x', length: entry.size.length});
  const sourceTriangles = countTris(doc);

  const body = doc.getRoot().listNodes().find(node => node.getMesh());
  if (entry.id === 'city_car') {
    // The source hatchback sat at an angle. Keep its wheel contact patches level.
    transformMesh(body.getMesh(), new Matrix4().makeTranslation(0,-.067,0).multiply(new Matrix4().makeRotationZ(.084)).elements);
  }
  const budget = detailedTarget[entry.id] ?? 103000;
  console.log(entry.id, 'source', sourceTriangles, 'triangles');
  if (sourceTriangles > budget) {
    await doc.transform(simplify({simplifier: MeshoptSimplifier, ratio: budget / sourceTriangles, error: .0009, lockBorder: false}));
  }
  await doc.transform(prune({keepAttributes:true}));
  const beforeSplit = countTris(doc);
  partitionWheels(doc, entry);
  if (countTris(doc) !== beforeSplit) throw new Error('Part extraction discarded faces: ' + entry.id);
  await doc.transform(prune({keepAttributes:true}), textureCompress({
    encoder: sharp, targetFormat: 'webp', resize: [2048, 2048], quality: 94,
  }));

  const near = await io.readBinary(await io.writeBinary(doc));
  await near.transform(meshopt({encoder: MeshoptEncoder, level: 'medium'}));
  await io.write(publicDir + entry.near.file, near);
  entry.near = report(near, entry.near.file, sourceTriangles);
  entry.mid = entry.near;

  await doc.transform(simplify({simplifier: MeshoptSimplifier, ratio: .27, error: .006, lockBorder: false}),
    prune({keepAttributes:true}), textureCompress({encoder:sharp,targetFormat:'webp',resize:[1024,1024],quality:89}),
    meshopt({encoder:MeshoptEncoder,level:'medium'}));
  await io.write(publicDir + entry.far.file, doc);
  entry.far = report(doc, entry.far.file, sourceTriangles);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, (_, value) => typeof value==='number' ? +value.toFixed(5) : value, 2) + '\n');
  console.log(entry.id, 'near', entry.near.triangles, 'triangles', entry.near.MB.toFixed(1), 'MB / far', entry.far.triangles, 'triangles');
}
