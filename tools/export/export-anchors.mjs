#!/usr/bin/env node
/**
 * Export the game's interaction anchors for Crusher (register FND-13, integration plan I-03, MAC M0).
 *
 * Reads the client's own data modules, with no copies of their numbers, and writes one versioned JSON file:
 *   - interaction points: counters, shelves, tables, switches, storage, beds, rest spots, parcel desk;
 *   - entrances: building doors, and the outside and inside points of the estate's enterable buildings;
 *   - spawns: new game, wake-up, the estate street spawn;
 *   - vehicle seat anchors: every rigged city vehicle (vehicle-local metres).
 *
 * World frame: the Abuja frame of the one-city world (location `wuse-2`), metres, x east, z south, y up.
 * The estate's own street frame is converted with `estateToAbuja` (world/link/abujaLink.ts).
 *
 * `y` is null where the game sets the height from the ground at run time. It is not guessed here.
 *
 * Usage: node tools/export/export-anchors.mjs [outFile]
 * Default output: docs/handover-crusher/anchors/anchors-v1.json
 */
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = join(ROOT, 'apps/client/src');
const OUT = resolve(process.argv[2] ?? join(ROOT, 'docs/handover-crusher/anchors/anchors-v2.json'));

const SOURCES = {
  layout: 'world/streetlife/layout.ts',
  link: 'world/link/abujaLink.ts',
  enterable: 'world/buildings/enterable.ts',
  shop: 'world/buildings/mamaChidi.ts',
  restaurant: 'world/buildings/restaurant.ts',
  home: 'world/buildings/starterHome.ts',
  additions: 'world/buildings/estateAdditions.ts',
  community: 'world/community/communityPlan.ts',
  room: 'world/community/slumRoomPlan.ts',
  rigs: 'world/vehicles/vehicleRigs.ts',
};
const load = async (k) => import(pathToFileURL(join(SRC, SOURCES[k])).href);
const [layout, link, enterable, shop, restaurant, home, additions, community, room, rigs] = await Promise.all(
  Object.keys(SOURCES).map(load),
);

const r3 = (n) => (n == null ? null : Math.round(n * 1000) / 1000);
const yawOut = (y) => (y == null ? null : Math.round(y * 10000) / 10000);

/** Estate street frame (s, u) → Abuja frame, plus the street heading there. */
function estatePoint(s, u) {
  const p = layout.streetPoint(s, u, 0);
  const [x, z] = link.estateToAbuja(p.x, p.z);
  return { x: r3(x), z: r3(z), streetYaw: yawOut(link.estateYawToAbuja(layout.streetYaw(s))), estateFrame: { s: r3(s), u: r3(u) } };
}

const anchors = [];
const add = (a) => anchors.push({ world: 'wuse-2', level: 'ground', y: null, yaw: null, radius: null, ...a });

// ---- enterable buildings: the estate originals (estate street) and the New Dawn copies
const DEFS = [
  { def: shop.MAMA_CHIDI, stations: shopStations(), src: SOURCES.shop },
  { def: restaurant.RESTAURANT, stations: restaurantStations(), src: SOURCES.restaurant },
  { def: home.STARTER_HOME, stations: homeStations(), src: SOURCES.home },
];
function shopStations() {
  const S = shop.SHOP_STATIONS;
  return [
    { id: 'counter', kind: 'counter', x: S.counter.x, z: S.counter.z, radius: S.counter.radius },
    ...S.shelves.map((v) => ({ id: `shelf.${v.id}`, kind: 'shelf', x: v.x, z: v.z, radius: v.radius, label: v.name })),
  ];
}
function restaurantStations() {
  const S = restaurant.RESTAURANT_STATIONS;
  return [
    { id: 'counter', kind: 'counter', x: S.counter.x, z: S.counter.z, radius: S.counter.radius },
    ...S.tables.map((t) => ({ id: `table.${t.id}`, kind: 'table', x: t.standX, z: t.standZ, radius: t.radius, label: t.name })),
  ];
}
function homeStations() {
  const S = home.HOME_STATIONS;
  return [
    { id: 'light_switch', kind: 'switch', x: S.lightSwitch.x, z: S.lightSwitch.z, radius: S.lightSwitch.radius },
    { id: 'storage', kind: 'storage', x: S.storage.x, z: S.storage.z, radius: S.storage.radius },
    { id: 'bed', kind: 'bed', x: S.bed.x, z: S.bed.z, radius: S.bed.radius },
  ];
}
const doorsOf = (def) =>
  def.openings
    .filter((o) => o.kind === 'door')
    .map((o, i) => ({ id: `door${i ? i + 1 : ''}`, kind: 'entrance', x: -def.width / 2, z: (o.z0 + o.z1) / 2, width: r3(o.z1 - o.z0) }));

for (const { def, stations, src } of DEFS) {
  // estate original: building local → estate street → Abuja
  for (const st of [...doorsOf(def), ...stations]) {
    const { s, u } = enterable.toStreet(def, st.x, st.z);
    const p = estatePoint(s, u);
    add({
      id: `estate.${def.id}.${st.id}`, kind: st.kind, building: def.id, placement: 'estate street (one-city position in Wuse II is a shell; interactive in the Abuja Estate location)',
      x: p.x, z: p.z, estateFrame: p.estateFrame, radius: st.radius ?? null, width: st.width, label: st.label, local: { x: st.x, z: st.z },
      source: src,
    });
  }
  // New Dawn copy: building local → world (local x east, z south)
  const b = community.COMMUNITY_BUILDINGS.find((c) => c.def.id === def.id);
  if (!b) continue;
  for (const st of [...doorsOf(def), ...stations]) {
    const [x, z] = community.toWorld(b, st.x, st.z);
    add({
      id: `newdawn.${def.id}.${st.id}`, kind: st.kind, building: def.id, placement: 'New Dawn Community',
      x: r3(x), z: r3(z), y: b.floorY, radius: st.radius ?? null, width: st.width, label: st.label, local: { x: st.x, z: st.z },
      source: `${src}; ${SOURCES.community}`,
    });
  }
}

// ---- the estate's other enterable buildings (owner's uploads, 16 Dec)
for (const d of additions.ESTATE_ADDITIONS) {
  const o = estatePoint(d.outside.s, d.outside.u);
  const i = estatePoint(d.inside.s, d.inside.u);
  add({ id: `estate.${d.id}.outside`, kind: 'entrance', building: d.id, label: d.name, use: d.use, placement: 'estate street', x: o.x, z: o.z, estateFrame: o.estateFrame, yaw: o.streetYaw, source: SOURCES.additions });
  add({ id: `estate.${d.id}.inside`, kind: 'entrance-inside', building: d.id, label: d.name, use: d.use, placement: 'estate street', x: i.x, z: i.z, estateFrame: i.estateFrame, yaw: i.streetYaw, source: SOURCES.additions });
  const c = additions.counterSpot(d);
  if (c) {
    const p = estatePoint(c.s, c.u);
    add({ id: `estate.${d.id}.counter`, kind: 'counter', building: d.id, label: d.name, use: d.use, placement: 'estate street', x: p.x, z: p.z, estateFrame: p.estateFrame, source: SOURCES.additions });
  }
}

// ---- Room 7, the starter room in New Dawn (floor height is set when the room is drawn)
{
  const R = room.ROOM_STATIONS, REST = room.ROOM_REST;
  const pt = (id, kind, lx, lz, extra = {}) => {
    const w = room.roomToWorld(lx, lz);
    add({ id: `newdawn.room7.${id}`, kind, building: `slum-room-${room.SLUM_ROOM_NUMBER}`, placement: 'New Dawn Community', x: r3(w.x), z: r3(w.z), local: { x: lx, z: lz }, source: SOURCES.room, ...extra });
  };
  pt('door', 'entrance', R.doorway.x, R.doorway.z, { width: r3(room.SLUM_ROOM.door.x1 - room.SLUM_ROOM.door.x0) });
  pt('light_switch', 'switch', R.lightSwitch.x, R.lightSwitch.z);
  pt('trunk', 'storage', R.trunk.x, R.trunk.z);
  for (const [k, v] of Object.entries(REST)) {
    pt(`${k}.stand`, 'rest-approach', v.stand.x, v.stand.z);
    pt(`${k}.seat`, k === 'mattress' ? 'lie' : 'sit', v.seat.x, v.seat.z, { yaw: yawOut(room.roomYaw(v.yaw)), seatHeightAboveFloor: v.seat.y });
  }
}

// ---- parcel desk (Mama Chidi's delivery job)
add({ id: 'newdawn.parcel_desk', kind: 'job-dropoff', placement: 'New Dawn Community', x: r3(community.PARCEL_DESK_POINT.x), z: r3(community.PARCEL_DESK_POINT.z), source: SOURCES.community });

// ---- spawns
const S = community.COMMUNITY_START;
add({ id: 'spawn.new_game_street', kind: 'spawn', placement: 'New Dawn main street', x: r3(S.x), z: r3(S.z), y: S.y, yaw: yawOut(S.yaw), note: 'Height reset from the ground when placed', source: SOURCES.community });
{
  // Same formula as WAKE_POINT in apps/client/src/App.tsx (App.tsx cannot be loaded outside the browser).
  const w = room.roomToWorld(room.ROOM_REST.mattress.stand.x, room.ROOM_REST.mattress.stand.z);
  add({ id: 'spawn.wake_room7', kind: 'spawn', placement: 'Room 7, New Dawn', x: r3(w.x), z: r3(w.z), y: S.y, yaw: yawOut(room.roomYaw(Math.PI)), note: 'New game wakes here (22 Dec 2026, uncommitted). Recomputed from the App.tsx formula', source: `apps/client/src/App.tsx; ${SOURCES.room}` });
}
{
  const p = estatePoint(layout.SPAWN.s, layout.SPAWN.u);
  add({ id: 'spawn.estate_street', kind: 'spawn', placement: 'estate street (reset spawn)', x: p.x, z: p.z, estateFrame: p.estateFrame, yaw: p.streetYaw, source: SOURCES.layout });
}

// ---- vehicle seat anchors (vehicle-local: x right, y up, z forward, metres; left-hand drive puts the driver on +X)
const vehicles = rigs.riggedVehicles().map((v) => ({
  id: v.id, status: v.status, category: v.category, driveSide: v.driveSide, doors: v.doors, cabin: v.cabin,
  firstPerson: v.firstPerson, cabinCentreX: v.cabinCentreX, steering: v.steering,
  seats: v.occupants?.seats ?? null, footwell: v.occupants?.floor ?? null, roof: v.occupants?.roof ?? null,
  doorZ: v.occupants?.doorZ ?? null, rider: v.occupants?.rider ?? null,
  note: v.occupants ? undefined : 'No measured occupants: seats come from fleetSpec estimates',
}));

// ---- version stamp
const sh = (cmd) => { try { return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return null; } };
const files = Object.values(SOURCES).map((f) => {
  const p = join(SRC, f);
  return { file: `apps/client/src/${f}`, sha256: createHash('sha256').update(readFileSync(p)).digest('hex'), uncommitted: !!sh(`git status --porcelain -- "${relative(ROOT, p)}"`) };
});
// ---- Wuse II places (v2, 22 Dec 2026): the owner's model sites on real OSM buildings (banks, hotels, clubs, market,
// properties for sale) with their generated rooms, and the five flagship venues. Doors are nominal: at run time the game
// moves the door point up to 8 m out from the walls until it stands on open ground (Wuse2ModelSites.tsx doorAt), so a
// server check should allow for that. Room points use the room's own frame (interiors/SiteRoom.tsx); the room's floor
// height is set at run time (y null). Clubs with the owner's interior model (interiors/modelInteriors.ts) place their
// bar and exit from that model at run time and are listed by door only.
const W2 = 'world/wuse2/';
const [sites, venues, rooms, modelRooms] = await Promise.all(
  ['modelSites.ts', 'flagshipVenues.ts', 'interiors/roomLayout.ts', 'interiors/modelInteriors.ts'].map((f) => import(pathToFileURL(join(SRC, W2 + f)).href)),
);
for (const site of sites.MODEL_SITES) {
  const label = sites.siteLabel(site);
  add({ id: `w2site.${site.id}.door`, kind: 'entrance', building: `osm-way-${site.osmBuilding}`, label, use: site.kind, placement: 'Wuse II (real OSM building)', x: r3(site.door[0]), z: r3(site.door[1]), nominal: 'door point moved up to 8 m out from the walls at run time', interactions: ['msite_' + site.id, 'msite_sale_' + site.id, 'msite_enter_' + site.id], source: W2 + 'modelSites.ts; ' + W2 + 'Wuse2ModelSites.tsx' });
  if (!site.room) continue;
  if (rooms && modelRooms.interiorFor(site.id)) { add({ id: `w2site.${site.id}.room`, kind: 'room', building: `osm-way-${site.osmBuilding}`, label, placement: 'Wuse II room (owner interior model)', x: r3(site.room.centre[0]), z: r3(site.room.centre[1]), note: 'bar and exit come from the owner model at run time (ModelRoom.tsx): not exported', source: W2 + 'interiors/modelInteriors.ts' }); continue; }
  const L = rooms.roomLayout(rooms.roomKindOf(site), site.room.w, site.room.d);
  const c = Math.cos(site.room.yaw), sn = Math.sin(site.room.yaw), cx = site.room.centre[0], cz = site.room.centre[1];
  const tw = ([u, v]) => [r3(cx + u * c + v * sn), r3(cz - u * sn + v * c)];
  const src = W2 + 'interiors/roomLayout.ts; ' + W2 + 'interiors/SiteRoom.tsx';
  const [ex, ez] = tw(L.entry.at), [xx, xz] = tw(L.exit);
  add({ id: `w2site.${site.id}.room_entry`, kind: 'entrance-inside', building: `osm-way-${site.osmBuilding}`, label, placement: 'Wuse II room', x: ex, z: ez, yaw: yawOut(site.room.yaw + L.entry.yaw), source: src });
  add({ id: `w2site.${site.id}.room_exit`, kind: 'exit', building: `osm-way-${site.osmBuilding}`, label, placement: 'Wuse II room', x: xx, z: xz, radius: 1.6, interactions: ['siteroom_leave'], source: src });
  if (L.counter) { const [kx, kz] = tw(L.counter.at); add({ id: `w2site.${site.id}.counter`, kind: 'counter', building: `osm-way-${site.osmBuilding}`, label: `${label}: ${L.counter.label}`, placement: 'Wuse II room', x: kx, z: kz, radius: 1.8, interactions: ['siteroom_counter'], source: src }); }
}
for (const v of venues.FLAGSHIP_VENUES) {
  add({ id: `w2venue.${v.id}`, kind: 'entrance', building: v.osmBuilding ? `osm-way-${v.osmBuilding.wayId}` : v.id, label: v.name, placement: 'Wuse II flagship venue (fictional business on a real OSM footprint)', x: r3(v.x), z: r3(v.z), yaw: yawOut(v.yaw), radius: 3.4, interactions: ['flagship_' + v.id], source: W2 + 'flagshipVenues.ts' });
}

// v2 (22 Dec 2026): where each anchor's interaction answers. The estate's stations answer only in the Abuja Estate
// location (its street frame, estateFrame) or inside the New Dawn copies (gameplay/interactions.ts nearbyInteractables);
// at their one-city position in Wuse II the estate buildings are shells. Checked in play 22 Dec (README).
for (const a of anchors) a.answersIn = a.id.startsWith('estate.') ? 'abuja-estate' : 'wuse-2';
const ids = anchors.map((a) => a.id);
const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dup.length) throw new Error(`duplicate anchor ids: ${dup.join(', ')}`);

const out = {
  schema: 'naija-life.anchors',
  version: 2,
  generated: new Date().toISOString(),
  commit: sh('git rev-parse HEAD'),
  workingTreeDirty: !!sh('git status --porcelain'),
  frame: {
    world: 'Abuja frame of the one-city world, location id "wuse-2"; metres; x east, z south, y up',
    answersIn: 'location where the interaction answers: "wuse-2", or "abuja-estate" (use estateFrame s/u there; at x/z in Wuse II the estate buildings are shells)',
    estateFrame: 'estate street frame (s along the street, u across), as world/streetlife/layout.ts uses it',
    yaw: 'radians about +y, as the client uses it (0 faces -z)',
    level: 'all "ground" today: no multi-level surfaces in play (bridges wait for the multi-level engine)',
    yNull: 'height set from the ground at run time, not stored',
    vehicles: 'vehicle-local metres: x right, y up, z forward; left-hand drive, driver on +X',
  },
  sources: files,
  counts: { anchors: anchors.length, vehicles: vehicles.length },
  anchors,
  vehicles,
  notOrNotYetIncluded: [
    'Wuse II furnished interiors and the Estate app listings: merged into the main folder 22 Dec (uncommitted), not exported yet (register FND-19)',
    'Wuse II shop copies (wuse2CopyPlan.ts): its extensionless import resolves only under Vite; next export',
    'Room floor heights (y) of the Wuse II rooms: set at run time',
    'Per-vehicle boarding and exit points: derived at run time from fleet specs (vehicleAdapter.ts exits)',
    'Street NPC posts and taxi kerb points',
  ],
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${relative(ROOT, OUT)}: ${anchors.length} anchors, ${vehicles.length} vehicles`);
