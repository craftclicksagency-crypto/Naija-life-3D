import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { districtById } from '../../packages/shared/src/worldRegistry.ts';
import { buildAbujaNetwork } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { deriveTile, type TileGrey, type TileIndexEntry, type TileRoads } from '../../apps/client/src/world/wuse2/tiles/tileData.ts';
import { FLAGSHIP_VENUES, flagshipVenueById } from '../../apps/client/src/world/wuse2/flagshipVenues.ts';
import { distToRing } from '../../apps/client/src/world/wuse2/geo/streetFurniture.ts';
import { placeById } from '../../packages/shared/src/placesRegistry.ts';
import { executeLandmarkActionWith, landmarkActionsFor } from '../../apps/client/src/gameplay/landmarkActionsCore.ts';

/**
 * The "CBD" that stood south of Wuse II was invented (hand-drawn roads with real names, made-up OSM ids, game-design
 * buildings). That square is real Wuse II: it is now the OSM tile wuse2-s1 (tests/geo/tiles.test.ts). The real Central
 * Business District is elsewhere and is map-only. Eagle Square is not a 3D venue; the Financial Towers and the Central
 * Vault became fictional venues on real OSM buildings in that tile. Run: npm run test:geo
 */
test('no CBD in the streamed world: the south square is OSM Wuse II, and the CBD stays a planned, map-only district', () => {
  const index = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/index.json', 'utf8')) as { tiles: TileIndexEntry[] };
  assert.equal(index.tiles.some((t) => t.id === 'cbd' || t.districtId === 'central-business-district'), false, 'no CBD tile is streamed');
  const s1 = index.tiles.find((t) => t.id === 'wuse2-s1');
  assert.ok(s1 && s1.districtId === 'wuse-2');
  assert.deepEqual(s1.offset, [0, 1]);
  const cbd = districtById('central-business-district')!;
  assert.equal(cbd.status, 'planned', 'the real CBD is not playable 3D');
  assert.equal(cbd.bounds, null, 'no bounds claimed for the CBD');
  // Eagle Square: a wanted place with no collected position (never placed at invented coordinates)
  const eagle = placeById('abuja-eagle-square')!;
  assert.equal(eagle.status, 'not-collected');
  assert.equal(eagle.latLon, null);
  assert.equal(FLAGSHIP_VENUES.some((v) => /eagle/i.test(v.id + v.name)), false, 'Eagle Square is not a 3D venue');
  assert.deepEqual(landmarkActionsFor('cbd-eagle-square'), []);
});

test('the towers and the vault: fictional venues at real OSM buildings of the south tile, reachable on foot and by car', () => {
  const index = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/index.json', 'utf8')) as { tiles: TileIndexEntry[] };
  const s1 = index.tiles.find((t) => t.id === 'wuse2-s1')!;
  const grey = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/wuse2-s1/tile.json', 'utf8')) as TileGrey;
  const roads = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/wuse2-s1/roads.json', 'utf8')) as TileRoads;
  const tile = deriveTile(s1, grey, roads);
  const wuseStreets = JSON.parse(fs.readFileSync('apps/client/public/geo/streets/wuse-2.json', 'utf8')) as {
    roads: { osmId?: number; name: string | null; highway: string; lanes?: number | null; oneway?: boolean; width: number; xz?: [number, number][] }[];
  };
  const have = new Set(wuseStreets.roads.map((r) => r.osmId));
  const extra = grey.roads.filter((r) => !have.has(r.osmId)).map((r) => ({ osmId: r.osmId, name: r.name, highway: r.highway, lanes: r.lanes, oneway: r.oneway, width: roads.roads.find((m) => m.osmId === r.osmId)?.widthM ?? 7, xz: r.points }));
  const wuseBounds = districtById('wuse-2')!.bounds!;
  const net = buildAbujaNetwork([...wuseStreets.roads, ...extra], [{ min: wuseBounds.min, max: wuseBounds.max }, s1.bounds]);
  const spawn = districtById('wuse-2')!.spawns[0];
  for (const id of ['w2-towers', 'w2-vault']) {
    const v = flagshipVenueById(id)!;
    assert.ok(v && v.districtId === 'wuse-2', id);
    assert.doesNotMatch(v.name, /CBD|Central Bank|Eagle/i, `${id}: fictional name`);
    // the building is a real OSM footprint of the tile; the recorded centre is its centre
    const b = grey.buildings.find((x) => x.osmId === v.osmBuilding!.wayId)!;
    assert.ok(b && /^osm/.test(b.footprintSource), `${id}: OSM way ${v.osmBuilding!.wayId} is a building of the tile`);
    const c = b.footprint.reduce((s, p) => [s[0] + p[0] / b.footprint.length, s[1] + p[1] / b.footprint.length], [0, 0]);
    assert.ok(Math.hypot(c[0] - v.osmBuilding!.centre[0], c[1] - v.osmBuilding!.centre[1]) < 0.05, `${id}: footprint centre`);
    // the door: inside the tile, clear of every building, within 12 m of the building and 6 m of a road
    assert.ok(tile.inside(v.x, v.z), `${id}: in the tile`);
    const clear = Math.min(...grey.buildings.map((x) => distToRing([v.x, v.z], x.footprint)));
    assert.ok(clear > 3.5, `${id}: door clear of buildings (${clear.toFixed(2)} m)`);
    assert.ok(distToRing([v.x, v.z], b.footprint) < 12, `${id}: door at its building`);
    // reachable: drive and walk routes from the Wuse II spawn end at the door
    for (const mode of ['drive', 'walk'] as const) {
      const r = net.route(spawn.x, spawn.z, v.x, v.z, mode);
      assert.ok(r && Math.hypot(r.points.at(-1)![0] - v.x, r.points.at(-1)![1] - v.z) < 6, `${id}: ${mode} route to the door`);
    }
  }
});

test('all 5 flagship Wuse II venues resolve valid coordinates and execute gameplay actions cleanly', () => {
  const expectedIds = ['w2-nightclub', 'w2-studio', 'w2-showroom', 'w2-towers', 'w2-vault'];
  assert.deepEqual(FLAGSHIP_VENUES.map((v) => v.id), expectedIds);

  for (const id of expectedIds) {
    const v = flagshipVenueById(id);
    assert.ok(v, `${id} must exist`);
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z), `${id} must have finite coordinates`);
    assert.ok(landmarkActionsFor(id).length > 0, `${id} must expose landmark actions`);
  }

  let balance = 25_000;
  let clout = 100;
  let heat = 0;
  let approval = 50;
  let equippedWeapon = false;
  let spunTrack = '';
  const tipRecipients: string[] = [];

  const env = {
    tipCash: (amount: number, recipient: { id: string; name: string; phrase: string }) => {
      tipRecipients.push(recipient.name);
      if (amount > balance) return { ok: false as const, message: 'Insufficient funds' };
      balance -= amount;
      clout += 15;
      return { ok: true as const };
    },
    payForService: (_id: string, _n: string, _d: string, amount: number) => {
      if (amount > balance) return { ok: false as const, message: 'Insufficient funds' };
      balance -= amount;
      return { ok: true as const };
    },
    creditEarnings: (_id: string, _n: string, _d: string, amount: number) => {
      balance += amount;
      return { ok: true as const };
    },
    addClout: (delta: number) => {
      clout += delta;
      return clout;
    },
    addHeat: (delta: number) => {
      heat = Math.min(100, heat + delta);
      return heat;
    },
    postGist: () => undefined,
    meetTopCompanion: () => ({ ok: true, companionName: 'Amaka' }),
    spinTopTrack: () => {
      spunTrack = 'Last Last';
      return { ok: true as const, title: 'Last Last', artist: 'Burna' };
    },
    claimRoyalties: () => ({ ok: true as const, amount: 2500 }),
    boostApproval: (delta: number) => {
      approval = Math.min(100, approval + delta);
      return approval;
    },
    hasEquippedWeapon: () => equippedWeapon,
  };

  const tip = executeLandmarkActionWith(env, 'w2-nightclub', 'tip-dj');
  assert.equal(tip.ok, true);
  assert.deepEqual(tipRecipients, ['VIP Lounge DJ'], 'the nightclub tip is handed to the DJ');
  assert.match(tip.message, /tipped/);
  assert.equal(clout, 120);

  const vip = executeLandmarkActionWith(env, 'w2-nightclub', 'vip-table');
  assert.equal(vip.ok, true);
  assert.equal(clout, 165);

  const track = executeLandmarkActionWith(env, 'w2-nightclub', 'request-top-track');
  assert.equal(track.ok, true);
  assert.equal(spunTrack, 'Last Last');

  const studio = executeLandmarkActionWith(env, 'w2-studio', 'open-ai-studio');
  assert.equal(studio.openPhoneApp, 'naijabeats');

  const showroom = executeLandmarkActionWith(env, 'w2-showroom', 'open-dealership');
  assert.equal(showroom.openPhoneApp, 'dealership');

  // Eagle Square is map-only: no venue, so its old rally action is refused and changes nothing
  const rally = executeLandmarkActionWith(env, 'cbd-eagle-square', 'presidential-rally');
  assert.equal(rally.ok, false);
  assert.equal(approval, 50);
  assert.equal(clout, 165);

  const merger = executeLandmarkActionWith(env, 'w2-towers', 'corporate-merger');
  assert.equal(merger.ok, true);
  assert.equal(balance, 31_000);

  // The Vault Heist was removed: not offered, and refused even when armed; no money, no Heat.
  assert.equal(landmarkActionsFor('w2-vault').some((x) => x.id === 'vault-heist'), false);
  equippedWeapon = true;
  const heatBefore = heat;
  const heist = executeLandmarkActionWith(env, 'w2-vault', 'vault-heist');
  assert.equal(heist.ok, false);
  assert.equal(balance, 31_000);
  assert.equal(heat, heatBefore);

  const escort = executeLandmarkActionWith(env, 'w2-vault', 'bullion-escort');
  assert.equal(escort.ok, true);
  assert.equal(balance, 49_000);
});
