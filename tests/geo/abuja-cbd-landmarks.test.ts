import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { districtById } from '../../packages/shared/src/worldRegistry.ts';
import { buildAbujaNetwork } from '../../apps/client/src/world/link/abujaNetwork.ts';
import { deriveTile, type TileGrey, type TileIndexEntry, type TileRoads } from '../../apps/client/src/world/wuse2/tiles/tileData.ts';
import { FLAGSHIP_VENUES, flagshipVenueById } from '../../apps/client/src/world/wuse2/flagshipVenues.ts';
import { executeLandmarkActionWith, landmarkActionsFor } from '../../apps/client/src/gameplay/landmarkActionsCore.ts';

test('cbd tile is registered in tiles/index.json and connects seamlessly with Wuse II road network', () => {
  const index = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/index.json', 'utf8')) as { tiles: TileIndexEntry[] };
  const cbd = index.tiles.find((t) => t.id === 'cbd');
  assert.ok(cbd, 'cbd tile must be registered in tiles/index.json');
  assert.deepEqual(cbd.offset, [0, 1]);

  const wuseBounds = districtById('wuse-2')!.bounds!;
  assert.ok(Math.abs(cbd.bounds.min[1] - wuseBounds.max[1]) < 0.01, 'cbd north edge must touch Wuse II south edge');
  assert.ok(Math.abs(cbd.bounds.min[0] - wuseBounds.min[0]) < 0.01, 'cbd west edge must align with Wuse II');
  assert.ok(Math.abs(cbd.bounds.max[0] - wuseBounds.max[0]) < 0.01, 'cbd east edge must align with Wuse II');

  const grey = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/cbd/tile.json', 'utf8')) as TileGrey;
  const roads = JSON.parse(fs.readFileSync('apps/client/public/geo/tiles/cbd/roads.json', 'utf8')) as TileRoads;
  const derived = deriveTile(cbd, grey, roads);
  assert.ok(derived.inside(-1648, -620), 'Eagle Square must be inside CBD tile');
  assert.ok(derived.drivable(-1763.23, -720), 'Independence Avenue / Shehu Shagari intersection must be drivable');

  const wuseStreets = JSON.parse(fs.readFileSync('apps/client/public/geo/streets/wuse-2.json', 'utf8')) as {
    roads: { osmId?: number; name: string | null; highway: string; lanes?: number | null; oneway?: boolean; width: number; xz?: [number, number][] }[];
  };
  const have = new Set(wuseStreets.roads.map((r) => r.osmId));
  const extra = grey.roads
    .filter((r) => !have.has(r.osmId))
    .map((r) => ({
      osmId: r.osmId,
      name: r.name,
      highway: r.highway,
      lanes: r.lanes,
      oneway: r.oneway,
      width: roads.roads.find((m) => m.osmId === r.osmId)?.widthM ?? 7,
      xz: r.points,
    }));

  const net = buildAbujaNetwork(
    [...wuseStreets.roads, ...extra],
    [{ min: wuseBounds.min, max: wuseBounds.max }, cbd.bounds],
  );

  const wuseSpawn = districtById('wuse-2')!.spawns[0];
  const eagle = flagshipVenueById('cbd-eagle-square')!;
  const towers = flagshipVenueById('cbd-skyscrapers')!;
  const routeToEagle = net.route(wuseSpawn.x, wuseSpawn.z, eagle.x, eagle.z, 'drive');
  const routeToTowers = net.route(wuseSpawn.x, wuseSpawn.z, towers.x, towers.z, 'walk');
  assert.ok(routeToEagle && routeToEagle.length > 100, 'Drive route from Wuse II spawn to Eagle Square (CBD) must exist');
  assert.ok(routeToTowers && routeToTowers.length > 100, 'Walk route from Wuse II spawn to Financial Towers (CBD) must exist');
});

test('all 6 flagship Wuse II & CBD venues resolve valid coordinates and execute gameplay actions cleanly', () => {
  const expectedIds = ['w2-nightclub', 'w2-studio', 'w2-showroom', 'cbd-eagle-square', 'cbd-skyscrapers', 'cbd-vault'];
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

  const env = {
    sprayCash: (amount: number) => {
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

  const spray = executeLandmarkActionWith(env, 'w2-nightclub', 'spray-dancefloor');
  assert.equal(spray.ok, true);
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

  const rally = executeLandmarkActionWith(env, 'cbd-eagle-square', 'presidential-rally');
  assert.equal(rally.ok, true);
  assert.equal(approval, 75);
  assert.equal(clout, 225);

  const merger = executeLandmarkActionWith(env, 'cbd-skyscrapers', 'corporate-merger');
  assert.equal(merger.ok, true);
  assert.equal(balance, 31_000);

  const heistBlocked = executeLandmarkActionWith(env, 'cbd-vault', 'vault-heist');
  assert.equal(heistBlocked.ok, false);

  equippedWeapon = true;
  const heistOk = executeLandmarkActionWith(env, 'cbd-vault', 'vault-heist');
  assert.equal(heistOk.ok, true);
  assert.equal(balance, 61_000);
  assert.equal(heat, 40);

  const escort = executeLandmarkActionWith(env, 'cbd-vault', 'bullion-escort');
  assert.equal(escort.ok, true);
  assert.equal(balance, 79_000);
});
