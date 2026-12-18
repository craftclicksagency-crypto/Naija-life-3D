import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { fleetSpec, seatEyeLocal, type FleetManifestEntry } from '../../apps/client/src/world/vehicles/fleetSpecs.ts';
import { validateVehicleSpec } from '../../apps/client/src/world/vehicles/vehicleAdapter.ts';
import { riggedVehicles, vehicleRigOf } from '../../apps/client/src/world/vehicles/vehicleRigs.ts';
import { pilotRequest } from '../../apps/client/src/dev/vehiclePilot.ts';
import { licenceBlockers, shippedVehicles } from '../../tools/release/check-licences.mjs';
import { isWithheld } from '../../apps/client/src/world/vehicles/withheldVehicles.ts';

/**
 * VR01 (17 Dec 2026): the City Hatch rig is checked against its model. Every measured value in vehicleRigs.ts is
 * measured again here from city_car_near.glb by ray casting the body, so the rig cannot drift from the geometry.
 */
const root = new URL('../../apps/client/', import.meta.url);
const city: Record<string, FleetManifestEntry> = JSON.parse(fs.readFileSync(new URL('src/world/vehicles/cityFleet.json', root), 'utf8'));

type V = [number, number, number];
async function load(file: string, match: RegExp = /^body$/) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(fs.readFileSync(new URL('public' + file, root))));
  const tris: [V, V, V][] = [];
  const nodes = doc.getRoot().listNodes();
  for (const n of nodes) {
    if (!match.test(n.getName()) || !n.getMesh()) continue;
    const m = n.getWorldMatrix();
    const tf = (p: number[]): V => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
    for (const pr of n.getMesh()!.listPrimitives()) {
      const pos = pr.getAttribute('POSITION')!, idx = pr.getIndices()!;
      const v = (i: number) => tf(pos.getElement(idx.getScalar(i), [0, 0, 0]));
      for (let i = 0; i < idx.getCount(); i += 3) tris.push([v(i), v(i + 1), v(i + 2)]);
    }
  }
  return { tris, nodes: nodes.map((n) => ({ name: n.getName(), at: n.getWorldMatrix().slice(12, 15) as V })) };
}
/** Hits of a ray along axis `a` (0 = x, 1 = y) through the point whose other two coordinates are given. */
function hits(tris: [V, V, V][], a: 0 | 1, p: V): number[] {
  const [i, j] = a === 0 ? [1, 2] : [0, 2];
  const out: number[] = [];
  for (const [A, B, C] of tris) {
    const d = (B[j] - C[j]) * (A[i] - C[i]) + (C[i] - B[i]) * (A[j] - C[j]);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((B[j] - C[j]) * (p[i] - C[i]) + (C[i] - B[i]) * (p[j] - C[j])) / d;
    const l2 = ((C[j] - A[j]) * (p[i] - C[i]) + (A[i] - C[i]) * (p[j] - C[j])) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < 0 || l2 < 0 || l3 < 0) continue;
    out.push(l1 * A[a] + l2 * B[a] + l3 * C[a]);
  }
  return out.sort((x, y) => y - x);
}

/** The owner's uploads of 18 Dec 2026, rigged in VR03. */
const VR03_IDS = ['eqs_580_2021', 'civic_type_r', 'cullinan', 'dawn_2016', 'cybertruck'];
const uploaded: Record<string, FleetManifestEntry> = JSON.parse(fs.readFileSync(new URL('src/world/vehicles/uploadedFleet.json', root), 'utf8'));
const original: Record<string, FleetManifestEntry> = JSON.parse(fs.readFileSync(new URL('src/world/vehicles/fleetManifest.json', root), 'utf8'));

test('only rigged cars change: the unrigged cars keep their seats, and the City Hatch keeps its VR01 seats', () => {
  const rigged = new Set(riggedVehicles().map((r) => r.id));
  // VR02 rigged all fifteen city vehicles and VR03 the owner's five uploads of 18 Dec; the original six and the
  // uploads of 16 Dec are not rigged
  assert.deepEqual([...rigged].sort(), [...Object.keys(city), ...VR03_IDS].sort());
  for (const e of [...Object.values(original), ...Object.values(uploaded)]) {
    if (VR03_IDS.includes(e.id)) continue;
    assert.equal(vehicleRigOf(e.id), null, `${e.id} is not rigged`);
    const s = fleetSpec(e);
    if (!s || s.vehicleClass === 'motorcycle' || s.vehicleClass === 'minibus') continue;
    assert.equal(s.seats[0].local[0], -s.seats[1].local[0], `${e.id}: front seats mirror about x = 0`);
  }
  // the City Hatch (VR01, accepted) has no measured occupants: its seats are exactly the VR01 values
  assert.deepEqual(fleetSpec(city.city_car)!.seats.map((x) => x.local.map((v) => +v.toFixed(3))), [[0.315, 0.45, -0.29], [-0.405, 0.45, -0.29], [0.315, 0.45, -1.19], [-0.405, 0.45, -1.19]]);
});

test('City Hatch rig: a valid spec, left-hand drive about the measured cabin centre, no first person', () => {
  const rig = vehicleRigOf('city_car')!;
  assert.ok(rig && rig.status === 'accepted' && !rig.occupants);
  const s = fleetSpec(city.city_car)!;
  assert.deepEqual(validateVehicleSpec(s), []);
  const [drv, pas, rl, rr] = s.seats;
  assert.equal(drv.id, 'driver');
  assert.ok(drv.local[0] > rig.cabinCentreX, 'driver on +X (left-hand drive)');
  for (const [a, b] of [[drv, pas], [rl, rr]]) assert.ok(Math.abs((a.local[0] + b.local[0]) / 2 - rig.cabinCentreX) < 1e-9, `${a.id}/${b.id} mirror about the cabin centre`);
  assert.ok(drv.local[2] < rig.steering.centre[2] - 0.5, 'driver sits behind the steering position');
  assert.ok(Math.abs(drv.local[0] - rig.steering.centre[0]) < 1e-9, 'driver in line with the steering position');
  // no steering-wheel mesh: nothing to turn, and the closed cabin gets no first-person camera
  assert.equal(s.steeringWheel, null);
  assert.equal(rig.firstPerson, false);
  assert.equal(seatEyeLocal(s, 'driver'), null);
});

test('City Hatch rig matches its model: cabin, roof, seats, doors, exits, wheels and ground contact', async () => {
  const rig = vehicleRigOf('city_car')!, s = fleetSpec(city.city_car)!, e = city.city_car;
  const { tris, nodes } = await load(e.near.file);
  // a closed shell: nothing modelled inside the cabin, no door, glass or steering-wheel nodes
  let inside = 0;
  for (const t of tris) {
    const c = [0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3);
    if (Math.abs(c[0]) < 0.25 * e.size.width && c[1] > 0.4 * e.size.height && c[1] < 0.75 * e.size.height && c[2] > -0.2 * e.size.length && c[2] < 0.1 * e.size.length) inside++;
  }
  assert.equal(inside, rig.measured.cabinTriangles);
  assert.equal(rig.cabin, 'closed-shell');
  assert.ok(!nodes.some((n) => /door|glass|window|seat|steer/i.test(n.name)), 'no door, glass, seat or steering parts');
  assert.equal(rig.doors, 'fused');
  assert.equal(rig.steering.mesh, false);
  // cabin centre line: midpoint of the body sides at seat height, front and rear cabin
  const mids: number[] = [];
  for (const z of [-0.3, -0.8]) for (const y of [0.6, 0.7, 0.8]) { const h = hits(tris, 0, [0, y, z]); mids.push((h[0] + h[h.length - 1]) / 2); }
  const cx = mids.reduce((a, b) => a + b) / mids.length;
  assert.ok(Math.abs(cx - rig.cabinCentreX) < 0.012, `cabin centre measured ${cx.toFixed(3)}`);
  const side = hits(tris, 0, [0, 0.6, -0.3]);
  assert.ok(Math.abs(side[0] - rig.measured.bodySide.plusX) < 0.02 && Math.abs(side[side.length - 1] - rig.measured.bodySide.minusX) < 0.02, `body sides ${side[0].toFixed(3)} / ${side[side.length - 1].toFixed(3)}`);
  // roof over the seats, beltline at the cowl
  const roof = (x: number, z: number) => hits(tris, 1, [x, 0, z])[0];
  const [drv, , rl] = s.seats;
  assert.ok(Math.abs(roof(drv.local[0], drv.local[2]) - rig.measured.roofAtDriver) < 0.02, `roof at the driver ${roof(drv.local[0], drv.local[2]).toFixed(3)}`);
  assert.ok(Math.abs(roof(rl.local[0], rl.local[2]) - rig.measured.roofAtRear!) < 0.03, `roof at the rear seat ${roof(rl.local[0], rl.local[2]).toFixed(3)}`);
  assert.ok(Math.abs(roof(0.36, rig.measured.cowlZ) - rig.measured.beltlineAtCowl) < 0.03, 'beltline at the cowl');
  for (const seat of s.seats) {
    // sitting height (hip to the top of the head) about 0.8 m, below the roof
    assert.ok(roof(seat.local[0], seat.local[2]) - seat.local[1] >= 0.8, `${seat.id}: head room`);
    // a seat about 0.5 m wide fits between the body sides
    const h = hits(tris, 0, [0, 0.7, seat.local[2]]);
    assert.ok(seat.local[0] + 0.25 < h[0] && seat.local[0] - 0.25 > h[h.length - 1], `${seat.id}: between the body sides`);
  }
  // the steering position: behind the cowl, under the beltline, above the floor, inside the body
  const st = rig.steering.centre;
  assert.ok(st[2] < rig.measured.cowlZ && st[1] < rig.measured.beltlineAtCowl && st[1] > e.wheels[0].hub[1] + 0.3);
  // door access points and exits stand outside the body (on the pavement or road), within the wheelbase or clear ends
  const sideAt = (z: number) => { const h = hits(tris, 0, [0, 0.5, z]); return { plus: h[0] ?? 0, minus: h[h.length - 1] ?? 0 }; };
  for (const a of s.access) {
    const b = sideAt(a.local[2]);
    assert.ok(a.local[0] > b.plus + 0.3 || a.local[0] < b.minus - 0.3, `${a.id}: outside the body`);
    assert.ok(a.local[2] < e.wheels[0].hub[2] && a.local[2] > e.wheels[2].hub[2], `${a.id}: between the axles (at a door)`);
  }
  for (const x of s.exits) {
    const ends = Math.abs(x.local[1]) > e.size.length / 2;
    const b = sideAt(Math.max(-2, Math.min(2, x.local[1])));
    assert.ok(ends || x.local[0] > b.plus + 0.5 || x.local[0] < b.minus - 0.5, `${x.id}: clear of the body`);
  }
  // wheel pivots on the hubs, tyres on the ground, front pair steerable about the vertical axis at the hub
  for (const w of e.wheels) {
    const n = nodes.find((x) => x.name === 'wheel_' + w.id)!;
    assert.ok(n && n.at.every((v, i) => Math.abs(v - w.hub[i]) < 0.005), `${w.id} pivot at the hub`);
    assert.ok(Math.abs(w.hub[1] - w.radius) < 0.005, `${w.id} tyre on the ground`);
  }
});

test('the pilot exists only in development, only for a rigged car, and never changes a licence', () => {
  assert.equal(pilotRequest('?vehiclePilot=city_car', true), 'city_car');
  assert.equal(pilotRequest('?vehiclePilot=city_car', false), null, 'never in a production or release build');
  assert.equal(pilotRequest('?vehiclePilot=escalade_2021', true), null, 'unrigged cars cannot be piloted');
  for (const r of riggedVehicles()) {
    assert.equal(pilotRequest(`?vehiclePilot=${r.id}`, true), r.id);
    assert.equal(pilotRequest(`?vehiclePilot=${r.id}`, false), null);
  }
  assert.equal(pilotRequest('?vehiclePilot=../x', true), null);
  assert.equal(pilotRequest('', true), null);
  const register = JSON.parse(fs.readFileSync(new URL('../../assets/licences/vehicles.json', import.meta.url), 'utf8'));
  const rec = [...(register.vehicles ?? []), ...(register.ownerMade ?? [])].find((r: { id?: string }) => r.id === 'city_car');
  assert.ok(rec, 'city_car has a licence record');
  assert.ok(!('rig' in rec) && !JSON.stringify(rec).includes('VR01'), 'the pilot left the licence record alone');
  for (const r of riggedVehicles()) {
    // the owner's uploads of 18 Dec (VR03) have no licence yet: their files' concerns are recorded under `uploads`
    const x = [...(register.vehicles ?? []), ...(register.ownerMade ?? []), ...(register.uploads ?? [])].find((q: { id?: string }) => q.id === r.id);
    assert.ok(x, `${r.id} has a licence record (or, for an upload, its recorded concerns)`);
    assert.ok(!('rig' in x) && !/VR0[12]/.test(JSON.stringify(x)), `${r.id}: rigging left the licence record alone`);
  }
});

/*
 * VR02 (18 Dec 2026): the other fourteen city vehicles. Each rig's measured occupants are checked here against its own
 * near model, so no seat, floor, roof, grip or peg can drift from the geometry (docs/assets/vehicle-rigging-vr02.md).
 */
const VR02 = riggedVehicles().filter((r) => r.occupants && r.rigged.startsWith('VR02'));
const near = (h: number[], v: number, tol: number) => h.some((y) => Math.abs(y - v) <= tol);
const hipZ = (id: string, z: number) => z + (id === 'driver' ? 0.2 : 0.15); // where SeatedFigure puts the hips

test('VR02 rigs: valid specs built from the measured occupants, by category, with no first person', () => {
  assert.equal(VR02.length, 14);
  for (const r of VR02) {
    const s = fleetSpec(city[r.id])!, o = r.occupants!;
    assert.deepEqual(validateVehicleSpec(s), [], r.id);
    assert.equal(r.status, 'accepted', `${r.id}: accepted by the owner (18 Dec 2026)`);
    assert.deepEqual(s.seats, o.seats.slice(0, s.capacity).map((x) => ({ id: x.id, local: x.local })), `${r.id}: the spec's seats are the measured ones`);
    assert.equal(s.seats[0].id, 'driver');
    for (const seat of s.seats) assert.ok(s.access.some((a) => a.seat === seat.id), `${r.id}: ${seat.id} has a boarding point`);
    for (const a of s.access) assert.ok(s.seats.some((x) => x.id === a.seat), `${r.id}: ${a.id} leads to a seat the car has`);
    assert.equal(r.firstPerson, false);
    assert.equal(seatEyeLocal(s, 'driver'), null);
    assert.equal(s.steeringWheel, null, `${r.id}: nothing animates a steering wheel`);
    if (r.category === 'motorcycle') {
      assert.equal(s.seats.length, 1);
      assert.deepEqual(s.access.map((a) => a.id), ['driver_door']);
      const { grips, pegs } = o.rider!;
      assert.ok(grips[0][0] > 0 && grips[0][0] === -grips[1][0] && pegs[0][0] > 0 && pegs[0][0] === -pegs[1][0], `${r.id}: +X side first, mirrored`);
      assert.ok(grips[0][2] > s.seats[0].local[2] + 0.5 && pegs[0][1] < s.seats[0].local[1] - 0.3, `${r.id}: grips ahead of the saddle, pegs below it`);
      continue;
    }
    const [drv, pas] = s.seats;
    assert.ok(drv.local[0] > r.cabinCentreX + 0.3, `${r.id}: left-hand drive (driver on +X)`);
    if (r.category !== 'bus') assert.ok(Math.abs((drv.local[0] + pas.local[0]) / 2 - r.cabinCentreX) < 1e-9 && drv.local[1] === pas.local[1] && drv.local[2] === pas.local[2], `${r.id}: front seats mirror about the cabin centre`);
    // the hands' target ahead of the hips and above the seat, in line with the driver
    const st = r.steering.centre, gap = st[2] - hipZ('driver', drv.local[2]);
    assert.ok(gap > 0.35 && gap < 0.65, `${r.id}: wheel ${gap.toFixed(2)} m ahead of the hips`);
    assert.ok(st[1] - drv.local[1] > 0.25 && st[1] - drv.local[1] < 0.6, `${r.id}: wheel above the seat`);
    assert.ok(Math.abs(st[0] - drv.local[0]) < 0.06, `${r.id}: wheel in front of the driver`);
    for (const seat of s.seats) assert.ok(seat.local[1] > o.floor && o.roof - seat.local[1] >= 0.85, `${r.id}: ${seat.id} between floor and roof`);
  }
});

test('VR02 rigs match their models: body, roof and cushions over the seats, wheel rims, grips and pegs, doors, exits and pivots', async () => {
  for (const r of VR02) {
    const e = city[r.id], s = fleetSpec(e)!, o = r.occupants!, H = e.size.height;
    const { tris, nodes } = await load(e.near.file);
    const front = e.wheels.find((w) => w.id === 'FL')!, rear = e.wheels.find((w) => w.id === 'RL')!;
    // body sides and the cabin centre line, sampled as the measuring tool samples them
    const mids: number[] = [];
    for (const z of [front.hub[2] - 0.6, (front.hub[2] + rear.hub[2]) / 2, rear.hub[2] + 0.5])
      for (const f of [0.35, 0.45, 0.55]) { const h = hits(tris, 0, [0, f * H, z]); if (h.length >= 2) mids.push((h[0] + h[h.length - 1]) / 2); }
    const cx = mids.reduce((a, b) => a + b) / mids.length;
    const cxRounded = r.category === 'motorcycle' || Math.abs(cx) < 0.006 ? 0 : cx; // within 6 mm of the wheel track: centred
    assert.ok(Math.abs(cxRounded - r.cabinCentreX) < 0.012, `${r.id}: cabin centre measured ${cx.toFixed(3)}`);
    const side = hits(tris, 0, [0, 0.45 * H, (front.hub[2] + rear.hub[2]) / 2]);
    assert.ok(Math.abs(side[0] - r.measured.bodySide.plusX) < 0.02 && Math.abs(side[side.length - 1] - r.measured.bodySide.minusX) < 0.02, `${r.id}: body sides ${side[0].toFixed(3)} / ${side[side.length - 1].toFixed(3)}`);
    // wheel pivots on the hubs (a motorcycle's front pivot is its fork)
    for (const w of e.wheels) {
      const n = nodes.find((x) => x.name === 'wheel_' + w.id)!;
      assert.ok(n && n.at.every((v, i) => Math.abs(v - w.hub[i]) < 0.005), `${r.id} ${w.id}: pivot at the hub`);
    }
    if (r.category === 'motorcycle') {
      assert.ok(nodes.some((n) => n.name === 'steer_FL'), `${r.id}: the fork steers`);
      const seat = s.seats[0].local, top = hits(tris, 1, [0, 0, hipZ('driver', seat[2])])[0];
      assert.ok(Math.abs(top - seat[1]) < 0.06, `${r.id}: hips on the saddle (top ${top.toFixed(3)})`);
      for (const [g, label] of [[o.rider!.grips[0], 'grip'], [o.rider!.pegs[0], 'peg']] as const) {
        const h = hits(tris, 0, [0, g[1], g[2]]).map(Math.abs);
        assert.ok(h.some((x) => Math.abs(x - g[0]) < 0.1), `${r.id}: a ${label} at x ±${g[0]} (surfaces at ${h.map((x) => x.toFixed(2)).join(', ')})`);
      }
      continue;
    }
    const driver = s.seats[0].local;
    for (const seat of s.seats) {
      const [x, y, z] = seat.local, hz = hipZ(seat.id, z);
      const col = hits(tris, 1, [x, 0, hz]);
      // the roof skin over each seat (racks and light bars above it are ignored), with head room under it
      const skin = col.find((h) => h <= o.roof + 0.12); // a roof skin moulded with ribs varies by ~0.1 m
      assert.ok(skin != null && skin - y >= 0.85, `${r.id}: ${seat.id} head room ${skin != null ? (skin - y).toFixed(2) : 'none'}`);
      assert.ok(Math.min(...col) < y - 0.05, `${r.id}: ${seat.id} has the body under it`);
      // a seat 0.44 m wide fits between the body sides (at the first height from hips to shoulders with walls: the
      // bus's window apertures are open)
      const w = [0.06, 0.15, 0.3].map((dy) => hits(tris, 0, [0, y + dy, hz])).find((h) => h.length >= 2)!;
      assert.ok(x + 0.22 < w[0] && x - 0.22 > w[w.length - 1], `${r.id}: ${seat.id} between the body sides`);
      if (r.cabin === 'modelled') assert.ok(col.some((h) => h > y - 0.07 && h < y + 0.1), `${r.id}: ${seat.id} on a modelled cushion (surfaces ${col.map((h) => h.toFixed(2)).join(', ')})`);
    }
    // the roof skin exists over the driver; the floor is no lower than the body under the driver's feet
    assert.ok(near(hits(tris, 1, [driver[0], 0, hipZ('driver', driver[2])]), o.roof, 0.03), `${r.id}: roof skin at ${o.roof} over the driver`);
    const feet = hits(tris, 1, [driver[0], 0, r.steering.centre[2] + 0.08]);
    assert.ok(Math.min(...feet) <= o.floor + 0.02, `${r.id}: floor ${o.floor} is not under the body`);
    if (r.cabin !== 'closed-shell') assert.ok(near(feet, o.floor, 0.05), `${r.id}: a modelled floor at ${o.floor} under the driver's feet (surfaces ${feet.map((h) => h.toFixed(2)).join(', ')})`);
    if (r.steering.mesh) {
      // a modelled wheel: the rim crosses a ray along x through the centre at about the radius
      const st = r.steering.centre, h = hits(tris, 0, st).map((v) => Math.abs(v - st[0]));
      assert.ok(h.some((d) => d > r.steering.radius - 0.08 && d < r.steering.radius + 0.06), `${r.id}: a rim around ${st.join(', ')}`);
    }
    if (r.cabin === 'closed-shell') {
      // a closed shell: along the driver's line, nothing between the roof and the underside in most of the cabin
      let empty = 0, rows = 0;
      for (let z = r.measured.cowlZ - 0.2; z > rear.hub[2] + 0.2; z -= 0.1) {
        const h = hits(tris, 1, [driver[0], 0, z]);
        if (h.length < 2) continue;
        rows++;
        if (!h.some((y) => y < h[0] - 0.12 && y > h[h.length - 1] + 0.12)) empty++;
      }
      assert.ok(empty >= 0.8 * rows, `${r.id}: closed shell (${empty}/${rows} rows empty)`);
    }
    // boarding points and exits stand outside the body
    const sideAt = (z: number) => { const h = hits(tris, 0, [0, 0.4 * H, z]); return { plus: h[0] ?? 0, minus: h[h.length - 1] ?? 0 }; };
    for (const a of s.access) {
      const b = sideAt(a.local[2]);
      assert.ok(a.local[0] > b.plus + 0.3 || a.local[0] < b.minus - 0.3, `${r.id}: ${a.id} outside the body`);
      if (r.category !== 'bus') assert.ok(a.local[2] < front.hub[2] && a.local[2] > rear.hub[2], `${r.id}: ${a.id} between the axles`);
    }
    for (const x of s.exits) {
      const ends = Math.abs(x.local[1]) > e.size.length / 2;
      const b = sideAt(Math.max(-e.size.length / 2 + 0.3, Math.min(e.size.length / 2 - 0.3, x.local[1])));
      assert.ok(ends || x.local[0] > b.plus + 0.5 || x.local[0] < b.minus - 0.5, `${r.id}: ${x.id} exit clear of the body`);
    }
  }
});

/** Every node with a mesh, in the model frame: names, pivots and the bounding box of all vertices. */
async function frame(file: string) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(fs.readFileSync(new URL('public' + file, root))));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const nodes = doc.getRoot().listNodes();
  for (const n of nodes) {
    if (!n.getMesh()) continue;
    const m = n.getWorldMatrix();
    for (const pr of n.getMesh()!.listPrimitives()) {
      const pos = pr.getAttribute('POSITION')!, p = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, p);
        const w = [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);
        for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], w[k]); hi[k] = Math.max(hi[k], w[k]); }
      }
    }
  }
  return { nodes: nodes.map((n) => ({ name: n.getName(), at: n.getWorldMatrix().slice(12, 15) })), lo, hi };
}

test('LOD contract (agreed with F08.2-A.1): wheel pivots on near, lods[0] and lods[1]; a body node and the same frame on every level', async () => {
  for (const e of Object.values(city)) {
    const levels = [e.near.file, ...(e.lods ?? []).map((l) => l.file)];
    const base = await frame(levels[0]);
    for (const [i, file] of levels.entries()) {
      const f = i === 0 ? base : await frame(file);
      assert.ok(f.nodes.some((n) => n.name === 'body'), `${file}: a body node`);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(f.lo[k] - base.lo[k]) < 0.02 && Math.abs(f.hi[k] - base.hi[k]) < 0.02, `${file}: the near model's frame and extents (axis ${k})`);
      if (i > 2) continue; // lods[2] and lods[3] merge the wheels into one mesh (shown beyond ~76 m, never occupied)
      for (const w of e.wheels) {
        const n = f.nodes.find((x) => x.name === 'wheel_' + w.id);
        assert.ok(n && n.at.every((v, j) => Math.abs(v - w.hub[j]) < 0.005), `${file}: wheel_${w.id} pivot at the hub`);
      }
      if (e.wheels.length === 2) assert.ok(f.nodes.some((n) => n.name === 'steer_FL'), `${file}: the motorcycle's fork node`);
    }
  }
});

/*
 * VR03 (18 Dec 2026): the owner's five uploads of 18 Dec, all with modelled cabins. The same checks as VR02, measured
 * again on each car's own near model: the seats on modelled cushions with head room under the roof skin (the Dawn's
 * roof is down: open to the sky), the floor under the driver's feet, the steering wheel in front of the driver (its own
 * turning node where the model has one, else a rim inside the body), boarding points and exits outside the body.
 */
const VR03 = riggedVehicles().filter((r) => r.rigged.startsWith('VR03'));

test('VR03 rigs: the five uploads of 18 Dec, valid specs from the measured occupants, release still blocked', () => {
  assert.deepEqual(VR03.map((r) => r.id).sort(), [...VR03_IDS].sort());
  const register = JSON.parse(fs.readFileSync(new URL('../../assets/licences/vehicles.json', import.meta.url), 'utf8'));
  for (const r of VR03) {
    const e = uploaded[r.id], s = fleetSpec(e)!, o = r.occupants!;
    assert.ok(e, `${r.id}: built (uploadedFleet.json)`);
    assert.deepEqual(validateVehicleSpec(s), [], r.id);
    assert.equal(r.status, 'pilot', `${r.id}: awaiting the owner's acceptance`);
    assert.equal(r.cabin, 'modelled');
    assert.deepEqual(s.seats, o.seats.slice(0, s.capacity).map((x) => ({ id: x.id, local: x.local })), `${r.id}: the spec's seats are the measured ones`);
    // a two-door car (the Dawn) has no rear doors: as in the other two-door cars, only the front seats have boarding points
    for (const seat of s.seats) if (!(s.access.length === 2 && seat.id.startsWith('rear'))) assert.ok(s.access.some((a) => a.seat === seat.id), `${r.id}: ${seat.id} has a boarding point`);
    assert.equal(seatEyeLocal(s, 'driver'), null, `${r.id}: no first person (user-supplied)`);
    const [drv, pas] = s.seats;
    assert.ok(drv.local[0] > r.cabinCentreX + 0.3 && drv.local[0] === -pas.local[0] && drv.local[2] === pas.local[2], `${r.id}: left-hand drive, front seats mirrored (each on its own measured cushion)`);
    // a separately modelled wheel (manifest) wins over the rig's, and they must agree
    const st = (e.steering ?? r.steering).centre;
    if (e.steering) assert.deepEqual(e.steering.centre, r.steering.centre, `${r.id}: the rig records the measured wheel`);
    assert.deepEqual(s.steeringWheel?.centre ?? null, e.steering?.centre ?? null, `${r.id}: only a separate wheel node turns`);
    const gap = st[2] - hipZ('driver', drv.local[2]);
    assert.ok(gap > 0.35 && gap < 0.65, `${r.id}: wheel ${gap.toFixed(2)} m ahead of the hips`);
    assert.ok(st[1] - drv.local[1] > 0.25 && st[1] - drv.local[1] < 0.6, `${r.id}: wheel above the seat`);
    assert.ok(Math.abs(st[0] - drv.local[0]) < 0.06, `${r.id}: wheel in front of the driver`);
    for (const seat of s.seats) assert.ok(seat.local[1] > o.floor && o.roof - seat.local[1] >= 0.85, `${r.id}: ${seat.id} between floor and roof`);
    // recorded under `uploads` (not a licence record), so the gate finds no licence and blocks release
    const rec = (register.uploads ?? []).find((q: { id?: string }) => q.id === r.id);
    assert.ok(rec && rec.status === 'unresolved' && rec.concerns.length > 0 && !('rig' in rec), `${r.id}: concerns recorded, untouched by the rig`);
    assert.ok(!(register.vehicles ?? []).some((q: { id?: string }) => q.id === r.id), `${r.id}: no licence record`);
    assert.match(licenceBlockers(shippedVehicles(), register).find((b: string) => b.startsWith(r.id + ':')) ?? '', /no licence record/, `${r.id}: release blocked`);
  }
});

test('VR03 rigs match their models: cushions, roof skin or open top, floor, steering wheel, body sides, doors and exits', { skip: VR03.every((r) => isWithheld(r.id)) && 'model files withheld: no licence recorded (docs/integration-dec18.md)' }, async () => {
  for (const r of VR03) {
    const e = uploaded[r.id], s = fleetSpec(e)!, o = r.occupants!, H = e.size.height;
    const { tris } = await load(e.near.file);
    const front = e.wheels.find((w) => w.id === 'FL')!, rear = e.wheels.find((w) => w.id === 'RL')!;
    const mids: number[] = [];
    for (const z of [front.hub[2] - 0.6, (front.hub[2] + rear.hub[2]) / 2, rear.hub[2] + 0.5])
      for (const f of [0.35, 0.45, 0.55]) { const h = hits(tris, 0, [0, f * H, z]); if (h.length >= 2) mids.push((h[0] + h[h.length - 1]) / 2); }
    const cx = mids.reduce((a, b) => a + b) / mids.length;
    assert.ok(Math.abs((Math.abs(cx) < 0.006 ? 0 : cx) - r.cabinCentreX) < 0.012, `${r.id}: cabin centre measured ${cx.toFixed(3)}`);
    const side = hits(tris, 0, [0, 0.45 * H, (front.hub[2] + rear.hub[2]) / 2]);
    assert.ok(Math.abs(side[0] - r.measured.bodySide.plusX) < 0.02 && Math.abs(side[side.length - 1] - r.measured.bodySide.minusX) < 0.02, `${r.id}: body sides ${side[0].toFixed(3)} / ${side[side.length - 1].toFixed(3)}`);
    const open = r.measured.roofAtDriver == null;
    for (const seat of s.seats) {
      const [x, y, z] = seat.local, hz = hipZ(seat.id, z);
      const col = hits(tris, 1, [x, 0, hz]);
      // the hips rest on a modelled cushion
      assert.ok(col.some((h) => Math.abs(h - y) < 0.03), `${r.id}: ${seat.id} on a modelled cushion (surfaces ${col.map((h) => h.toFixed(2)).join(', ')})`);
      if (open) assert.ok(col[0] < y + 0.85, `${r.id}: ${seat.id} open to the sky (top surface ${col[0].toFixed(2)})`);
      else {
        const skin = col[0];
        assert.ok(skin - y >= 0.85, `${r.id}: ${seat.id} head room ${(skin - y).toFixed(2)}`);
        const want = seat.id.startsWith('rear') ? r.measured.roofAtRear! : r.measured.roofAtDriver!;
        if (seat.id === 'driver' || seat.id === 'rear_left') assert.ok(Math.abs(skin - want) < 0.03, `${r.id}: roof ${skin.toFixed(3)} over ${seat.id} (rig ${want})`);
      }
      const w = [0.06, 0.15, 0.3].map((dy) => hits(tris, 0, [0, y + dy, hz])).find((h) => h.length >= 2)!;
      assert.ok(x + 0.22 < w[0] && x - 0.22 > w[w.length - 1], `${r.id}: ${seat.id} between the body sides`);
    }
    if (!open) assert.equal(o.roof, r.measured.roofAtDriver, `${r.id}: the occupants' roof is the skin over the driver`);
    const driver = s.seats[0].local, st = (e.steering ?? r.steering);
    const feet = hits(tris, 1, [driver[0], 0, st.centre[2] + 0.08]);
    assert.ok(near(feet, o.floor, 0.03), `${r.id}: a modelled floor at ${o.floor} under the driver's feet (surfaces ${feet.map((h) => h.toFixed(2)).join(', ')})`);
    // the steering wheel: its own node (it turns) or a rim inside the body; a ray along x through the centre meets the rim
    const wheelTris = e.steering ? (await load(e.near.file, /^steering_wheel$/)).tris : tris;
    assert.ok(wheelTris.length > 0, `${r.id}: steering-wheel geometry`);
    const rim = hits(wheelTris, 0, st.centre as V).map((v) => Math.abs(v - st.centre[0]));
    assert.ok(rim.some((d) => d > st.radius - 0.08 && d < st.radius + 0.06), `${r.id}: a rim around ${st.centre.join(', ')} (${rim.map((d) => d.toFixed(2)).join(', ')})`);
    const sideAt = (z: number) => { const h = hits(tris, 0, [0, 0.4 * H, z]); return { plus: h[0] ?? 0, minus: h[h.length - 1] ?? 0 }; };
    for (const a of s.access) {
      const b = sideAt(a.local[2]);
      assert.ok(a.local[0] > b.plus + 0.3 || a.local[0] < b.minus - 0.3, `${r.id}: ${a.id} outside the body`);
      assert.ok(a.local[2] < front.hub[2] && a.local[2] > rear.hub[2], `${r.id}: ${a.id} between the axles`);
    }
    for (const x of s.exits) {
      const ends = Math.abs(x.local[1]) > e.size.length / 2;
      const b = sideAt(Math.max(-e.size.length / 2 + 0.3, Math.min(e.size.length / 2 - 0.3, x.local[1])));
      assert.ok(ends || x.local[0] > b.plus + 0.5 || x.local[0] < b.minus - 0.5, `${r.id}: ${x.id} exit clear of the body`);
    }
  }
});
