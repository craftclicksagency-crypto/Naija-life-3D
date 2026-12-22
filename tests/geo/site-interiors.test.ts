/**
 * The rooms inside Wuse II's places (modelSites.ts room, interiors/roomLayout.ts): every room lies inside its building's real
 * footprint, every piece stands inside its room, and the arrival spot, the exit and the service counter are free to stand on.
 * Run: npm run test:geo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import data from '../../apps/client/src/world/wuse2/geo/modelSiteData.ts';
import { roomLayout, roomKindOf, pieceCorners, flatPlan, FURNITURE, type XZ } from '../../apps/client/src/world/wuse2/interiors/roomLayout.ts';

type Site = { id: string; kind: string; footprint: XZ[]; room?: { centre: XZ; yaw: number; w: number; d: number } };
const sites = (data as unknown as { sites: Site[] }).sites;
const rooms = sites.filter((s) => s.room);
const inside = (p: XZ, ring: XZ[]) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c; } return c; };
/** Distance from a point to a convex quad (0 inside). */
function distToQuad(p: XZ, q: XZ[]) {
  if (inside(p, q)) return 0;
  let best = Infinity;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], ab = [b[0] - a[0], b[1] - a[1]], L = ab[0] ** 2 + ab[1] ** 2;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / L));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1]));
  }
  return best;
}

test('every place has a room (the market its hall, inside its model), and the room lies inside its real footprint', () => {
  assert.equal(rooms.length, sites.length);
  for (const s of rooms) {
    const { centre, yaw, w, d } = s.room!, c = Math.cos(yaw), n = Math.sin(yaw);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const u = (a * w) / 2, v = (b * d) / 2;
      assert.ok(inside([centre[0] + u * c + v * n, centre[1] - u * n + v * c], s.footprint), `${s.id}: room corner inside the footprint`);
    }
    assert.ok(w >= 4 && d >= 4 && w <= 22 && d <= 20, `${s.id}: room size ${w} x ${d}`);
  }
});

test('every piece stands inside its room; arrival, exit and counter (homes and offices have none) are free to stand on (0.45 m)', () => {
  for (const s of rooms) {
    const L = roomLayout(roomKindOf(s), s.room!.w, s.room!.d);
    for (const p of L.pieces) {
      if (p.kind === 'model') assert.ok(FURNITURE[p.model], `${s.id}: ${p.model} is a known furniture model`);
      for (const [x, z] of pieceCorners(p)) assert.ok(Math.abs(x) <= L.w / 2 + 0.05 && Math.abs(z) <= L.d / 2 + 0.05, `${s.id}: ${p.kind === 'model' ? p.model : p.look} inside the room (${x.toFixed(2)}, ${z.toFixed(2)})`);
    }
    const solid = L.pieces.filter((p) => p.solid).map(pieceCorners);
    for (const [name, at] of [['arrival', L.entry.at], ['exit', L.exit], ...(L.counter ? [['counter', L.counter.at]] : [])] as [string, XZ][]) {
      assert.ok(Math.abs(at[0]) <= L.w / 2 - 0.45 && Math.abs(at[1]) <= L.d / 2 - 0.45, `${s.id}: ${name} inside the walls`);
      for (const q of solid) assert.ok(distToQuad(at, q) >= 0.45, `${s.id} (${s.kind} ${L.w} x ${L.d}): ${name} at ${at} is clear of the furniture`);
    }
  }
});

test('solid furniture never stands inside other solid furniture', () => {
  const apart = (a: XZ[], b: XZ[]) => [a, b].some((poly) => poly.some((p, i) => {
    const q = poly[(i + 1) % poly.length], n = [-(q[1] - p[1]), q[0] - p[0]];
    const pa = a.map((v) => v[0] * n[0] + v[1] * n[1]), pb = b.map((v) => v[0] * n[0] + v[1] * n[1]);
    return Math.max(...pa) <= Math.min(...pb) + 1e-3 || Math.max(...pb) <= Math.min(...pa) + 1e-3;
  }));
  for (const s of rooms) {
    const L = roomLayout(roomKindOf(s), s.room!.w, s.room!.d), solid = L.pieces.filter((p) => p.solid);
    const name = (p: (typeof solid)[number]) => (p.kind === 'model' ? p.model : p.look);
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) assert.ok(apart(pieceCorners(solid[i]), pieceCorners(solid[j])), `${s.id} (${roomKindOf(s)} ${L.w} x ${L.d}): ${name(solid[i])} and ${name(solid[j])} overlap`);
  }
});

test('every home large enough is a flat with two bedrooms, a parlour, a kitchen and a bathroom, and a player can walk from the front door to each', () => {
  const homes = rooms.filter((s) => roomKindOf(s as never) === 'home'), flats = homes.filter((s) => flatPlan('home', s.room!.w, s.room!.d));
  assert.ok(flats.some((s) => s.id === 'w2-prop-naijalyfe-penthouse'), 'the penthouse is a flat');
  for (const s of homes) assert.ok(flats.includes(s) || s.room!.w < 6 || s.room!.d < 4, `${s.id} (${s.room!.w} x ${s.room!.d}): laid out as a flat`);
  for (const s of flats) {
    const L = roomLayout('home', s.room!.w, s.room!.d), hw = L.w / 2, hd = L.d / 2;
    const walls = L.pieces.filter((p) => p.kind === 'box' && p.look === 'wall');
    // a row flat has three partitions (bathroom, two bedrooms), each in two pieces around its doorway; the others have two bedroom
    // walls in two pieces each and three bathroom walls
    const need = flatPlan('home', s.room!.w, s.room!.d) === 'row' ? 6 : 7;
    assert.ok(walls.length >= need, `${s.id}: the bedrooms' and the bathroom's walls (${walls.length})`);
    const beds = L.pieces.filter((p) => p.kind === 'model' && p.model === 'gothicbed_01');
    assert.equal(beds.length, 2, `${s.id}: two beds`);
    assert.ok(beds.some((b) => b.at[0] < 0) && beds.some((b) => b.at[0] > 0), `${s.id}: one bed in each bedroom`);
    // walk on a 0.2 m grid from the arrival spot, keeping the player's radius (0.35 m) off the walls and every solid piece
    const solid = L.pieces.filter((p) => p.solid).map(pieceCorners), step = 0.2, nx = Math.floor(L.w / step), nz = Math.floor(L.d / step);
    const free = (x: number, z: number) => Math.abs(x) <= hw - 0.35 && Math.abs(z) <= hd - 0.35 && solid.every((q) => distToQuad([x, z], q) >= 0.35);
    const cell = (p: XZ) => [Math.round((p[0] + hw) / step), Math.round((p[1] + hd) / step)];
    const seen = new Set<number>(), [ex, ez] = cell(L.entry.at), queue = [[ex, ez]];
    seen.add(ez * (nx + 1) + ex);
    while (queue.length) {
      const [i, j] = queue.pop()!;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = i + a, v = j + b, k = v * (nx + 1) + u;
        if (u < 0 || v < 0 || u > nx || v > nz || seen.has(k) || !free(u * step - hw, v * step - hd)) continue;
        seen.add(k); queue.push([u, v]);
      }
    }
    const sofa = L.pieces.find((p) => p.kind === 'model' && p.model === 'sofa_01');
    assert.ok(sofa, `${s.id}: a sofa in the parlour`);
    for (const b of beds) {
      const foot: XZ = [b.at[0], b.at[1] + 1.02 + 0.6], [i, j] = cell(foot);
      assert.ok(seen.has(j * (nx + 1) + i), `${s.id}: the bedroom at x ${b.at[0].toFixed(1)} is reachable from the door (foot of the bed)`);
    }
    // the kitchen and the bathroom: each fitting is there, and the player can stand within 0.6 m of the spot in front of it
    for (const m of ['toilet', 'washbasin', 'shower', 'fridge', 'kitchen_sink', 'electric_stove']) {
      const p = L.pieces.find((q) => q.kind === 'model' && q.model === m);
      assert.ok(p && p.kind === 'model', `${s.id}: a ${m}`);
      const [, , sz] = FURNITURE[m], front: XZ = [p.at[0] + Math.sin(p.yaw) * (sz / 2 + 0.5), p.at[1] + Math.cos(p.yaw) * (sz / 2 + 0.5)];
      const near = [...seen].some((k) => { const u = k % (nx + 1), v = Math.floor(k / (nx + 1)); return Math.hypot(u * step - hw - front[0], v * step - hd - front[1]) <= 0.6; });
      assert.ok(near, `${s.id}: the ${m} can be reached from the door`);
    }
    // a door in each inside doorway (two bedrooms and the bathroom): shut, it spans its doorway from wall to wall; swinging open
    // it passes through no wall and no solid piece
    assert.equal(L.doors.length, 3, `${s.id}: three inside doors`);
    const walls_ = walls.filter((p) => p.solid).map(pieceCorners);
    for (const [n, d] of L.doors.entries()) {
      const end = (a: number, t: number): XZ => [d.hinge[0] + Math.sin(a) * t, d.hinge[1] + Math.cos(a) * t];
      assert.ok(walls_.some((q) => distToQuad(d.hinge, q) < 0.03), `${s.id}: door ${n} is hinged at a wall's end`);
      assert.ok(walls_.some((q) => distToQuad(end(d.closed, d.width), q) < 0.01), `${s.id}: door ${n}, shut, reaches the wall across its doorway`);
      for (let k = 0; k <= 12; k++) {
        const a = d.closed + ((d.open - d.closed) * k) / 12;
        for (let t = 0.06; t <= d.width - 0.06; t += 0.06) {
          const hit = solid.findIndex((q) => inside(end(a, t), q));
          assert.equal(hit, -1, `${s.id}: door ${n} swinging (${k}/12) passes through a solid piece at ${t.toFixed(2)} m from its hinge`);
        }
      }
    }
  }
});
