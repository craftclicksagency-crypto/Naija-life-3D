/**
 * Junction detection and clustering from real OSM topology, shared by the discovery report and the world builder.
 *
 * Input is a list of road ways, each already projected to local metres:
 *   { id, name?, highway, oneway:boolean, layer:number, nodes:[osmNodeId...], pts:[[x,y]...] }   (nodes and pts aligned)
 *
 * A junction is an OSM node where three or more distinct neighbouring nodes meet (see findJunctionNodes). Real data needs care:
 *  - footways, crossings, steps and tracks are not roads that meet roads here;
 *  - a road split into two ways, renamed, or changing class is a continuation, not a junction;
 *  - a node shared by roads on different levels is a grade-separated crossing (a mapping error), not a junction,
 *    unless one of the ways ends there (a ramp);
 *  - a dual carriageway meets a side street at two nodes about 10 m apart: those are ONE junction.
 */

export const NON_ROAD = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track', 'corridor', 'bridleway', 'via_ferrata', 'platform', 'bus_stop', 'elevator']);

import { cleanName, nameKey } from './osm-tags.mjs';

const label = (u) => u.name ?? `(unnamed ${u.highway})`;
export const isUnnamedLabel = (l) => l.startsWith('(unnamed');
/** Names are compared without case, accents or abbreviations, so "Monrovia street" and "Monrovia St." are one road. */
const sameKey = (l) => (isUnnamedLabel(l) ? l : nameKey(l));
/** One entry per road, keeping the first spelling seen. */
const dedupeLabels = (labels) => {
  const seen = new Map();
  for (const l of labels) if (!seen.has(sameKey(l))) seen.set(sameKey(l), l);
  return [...seen.values()];
};

export function collectNodeUses(roadWays) {
  const nodeUse = new Map();
  for (const w of roadWays) {
    if (NON_ROAD.has(w.highway)) continue;
    const last = w.nodes.length - 1;
    w.nodes.forEach((id, i) => {
      const list = nodeUse.get(id) ?? [];
      list.push({
        way: w.id, name: cleanName(w.name) ?? null, highway: w.highway, oneway: !!w.oneway, layer: w.layer ?? 0,
        isEnd: i === 0 || i === last, idx: i, prev: i > 0 ? w.nodes[i - 1] : null, next: i < last ? w.nodes[i + 1] : null,
        x: w.pts[i][0], y: w.pts[i][1],
      });
      nodeUse.set(id, list);
    });
  }
  return nodeUse;
}

/**
 * A junction is decided by the road geometry meeting at a node, never by names:
 *  - count the DISTINCT neighbouring nodes the road ways run to; fewer than 3 is a continuation (two ways end to end, or
 *    two ways laid over the same stretch), 3 or more is a junction (so unnamed or same-named roads that cross are junctions,
 *    and a renamed road or an unnamed bridge deck is not);
 *  - three ends of the same-named road meeting, two of them one-way, is one road dividing into (or merging from) a dual
 *    carriageway, not a junction;
 *  - roads on different levels that both pass through the node are not connected.
 * @returns {{node:string, x:number, y:number, uses:object[], roads:string[]}[]} node is the OSM id
 */
export function findJunctionNodes(nodeUse) {
  const out = [];
  for (const [id, uses] of nodeUse) {
    if (uses.length < 2) continue;
    const neighbours = new Set();
    for (const u of uses) {
      if (u.prev != null && u.prev !== id) neighbours.add(u.prev);
      if (u.next != null && u.next !== id) neighbours.add(u.next);
    }
    if (neighbours.size < 3) continue;
    const roads = dedupeLabels(uses.map(label));
    if (uses.length === 3 && uses.every((u) => u.isEnd) && roads.length === 1 && uses.filter((u) => u.oneway).length >= 2) continue;
    const layers = new Set(uses.map((u) => u.layer));
    if (layers.size > 1 && uses.every((u) => !u.isEnd)) continue;
    out.push({ node: id, x: uses[0].x, y: uses[0].y, uses, roads });
  }
  return out;
}

/**
 * Merges the nodes of one real junction.
 *  Rule A (topology): two junction nodes that are consecutive junction nodes along one cross-street way within
 *    `maxPath` metres, where the other roads at each node are different one-way carriageways (or carry the same
 *    name), are the two carriageways of a dual-carriageway road. Unnamed non-one-way ways (driveways) never qualify.
 *  Rule B (names): two nodes crossing the same set of at least two named roads within `radius` metres, made of
 *    different ways (the same two ways meeting twice is not a dual carriageway).
 * A cluster is never allowed to grow beyond `maxDiameter` metres, so chains of driveways cannot collapse into one junction.
 */
export function clusterJunctions(raw, { maxPath = 25, radius = 20, maxDiameter = 30, roadWays = [] } = {}) {
  const byNode = new Map(raw.map((j, i) => [j.node, i]));
  const candidates = []; // [i, k, distance]
  const dist = (a, b) => Math.hypot(raw[a].x - raw[b].x, raw[a].y - raw[b].y);

  // Rule A
  for (const w of roadWays) {
    if (NON_ROAD.has(w.highway)) continue;
    let prev = null;
    let along = 0;
    for (let i = 0; i < w.nodes.length; i++) {
      if (i > 0) along += Math.hypot(w.pts[i][0] - w.pts[i - 1][0], w.pts[i][1] - w.pts[i - 1][1]);
      const ri = byNode.get(w.nodes[i]);
      if (ri === undefined) continue;
      if (prev && along - prev.along <= maxPath) {
        const a = raw[prev.ri], b = raw[ri];
        const othersA = a.uses.filter((u) => u.way !== w.id), othersB = b.uses.filter((u) => u.way !== w.id);
        const waysA = new Set(othersA.map((u) => u.way)), waysB = new Set(othersB.map((u) => u.way));
        const disjoint = [...waysA].every((x) => !waysB.has(x));
        const bothOneway = othersA.length > 0 && othersB.length > 0 && othersA.every((u) => u.oneway) && othersB.every((u) => u.oneway);
        // Two carriageways that are not tagged one-way still count if they carry the same NAME (a driveway chain does not).
        const labelsA = [...new Set(othersA.map((u) => sameKey(label(u))))].sort(), labelsB = [...new Set(othersB.map((u) => sameKey(label(u))))].sort();
        const sameNamed = labelsA.join('|') === labelsB.join('|') && labelsA.every((l) => !isUnnamedLabel(l));
        // One-way side streets with DIFFERENT names are different streets, not the two carriageways of one road.
        const namedA = labelsA.filter((l) => !isUnnamedLabel(l)).join('|'), namedB = labelsB.filter((l) => !isUnnamedLabel(l)).join('|');
        const nameConflict = namedA !== '' && namedB !== '' && namedA !== namedB;
        if (disjoint && waysA.size && waysB.size && ((bothOneway && !nameConflict) || sameNamed)) candidates.push([prev.ri, ri, dist(prev.ri, ri)]);
      }
      prev = { ri, along };
    }
  }
  // A roundabout is one junction however large its ring: every entry on the same ring merges (the diameter cap does not apply).
  for (const w of roadWays) {
    if (!w.roundabout || NON_ROAD.has(w.highway)) continue;
    const onRing = [...new Set(w.nodes.map((n) => byNode.get(n)).filter((i) => i !== undefined))];
    for (let i = 1; i < onRing.length; i++) candidates.push([onRing[i - 1], onRing[i], -1, true]);
  }
  // Rule B
  // The two nodes must involve different ways: the same two ways meeting twice is a zigzag or a bigon, not a dual carriageway.
  const key = (j) => [...new Set(j.roads.filter((r) => !isUnnamedLabel(r)).map(sameKey))].sort().join('|');
  const wayKey = (j) => [...new Set(j.uses.map((u) => u.way))].sort().join('|');
  for (let i = 0; i < raw.length; i++) for (let k = i + 1; k < raw.length; k++) {
    const d = dist(i, k);
    if (d <= radius && key(raw[i]) === key(raw[k]) && key(raw[i]).split('|').filter(Boolean).length >= 2 && wayKey(raw[i]) !== wayKey(raw[k])) candidates.push([i, k, d]);
  }

  // Greedy merge, closest pairs first, never exceeding the diameter cap.
  candidates.sort((p, q) => p[2] - q[2]);
  const parent = raw.map((_, i) => i);
  const members = raw.map((_, i) => [i]);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const [i, k, , force] of candidates) {
    const ri = find(i), rk = find(k);
    if (ri === rk) continue;
    const merged = [...members[ri], ...members[rk]];
    let diam = 0;
    if (!force) for (const a of merged) for (const b of merged) diam = Math.max(diam, dist(a, b));
    if (diam > maxDiameter) continue;
    parent[ri] = rk;
    members[rk] = merged;
  }
  const groups = new Map();
  raw.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  return [...groups.values()].map((idx) => {
    const g = idx.map((i) => raw[i]);
    return {
      nodes: g.map((j) => j.node),
      x: g.reduce((s, j) => s + j.x, 0) / g.length,
      y: g.reduce((s, j) => s + j.y, 0) / g.length,
      roads: dedupeLabels(g.flatMap((j) => j.roads)),
      uses: g.flatMap((j) => j.uses),
    };
  });
}
