/**
 * Checks a built world against the rules the grey-box depends on. Used by build-world.mjs and its tests.
 * Returns { errors: string[], warnings: string[], lines: string[] } where `lines` is a human-readable report.
 * Errors stop the build (nothing is written); warnings are printed and the build continues.
 */
const finite = (n) => Number.isFinite(n);
const MAX_ORDER_LINES = 40;

function polylineLength(pts) {
  return pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
}

/** Nearest point of a polyline to (x, y): { dist, along } with `along` the arc length from the first vertex. */
function nearestOnPolyline(pts, x, y) {
  let best = { dist: Infinity, along: 0 };
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
    if (d < best.dist) best = { dist: d, along: acc + Math.sqrt(len2) * t };
    acc += Math.sqrt(len2);
  }
  return best;
}

export function validateBuilt(world, params) {
  const errors = [];
  const warnings = [];
  const lines = [];
  const H = params.halfSizeMetres;
  const tol = 0.01;

  if (!world.sources?.length) errors.push('no sources recorded');
  const sourceIds = new Set((world.sources ?? []).map((s) => s.id));
  for (const s of world.sources ?? []) if (!s.licence || !s.retrieved) errors.push(`source ${s.id} lacks licence or retrieval date`);

  const seen = new Set();
  const dup = (kind, id) => {
    const k = `${kind}:${id}`;
    if (seen.has(k)) errors.push(`${kind} ${id}: duplicate id`);
    seen.add(k);
  };

  for (const r of world.roads) {
    dup('road', r.id);
    if (!sourceIds.has(r.sourceId)) errors.push(`road ${r.id}: unknown source`);
    if (r.points.length < 2) errors.push(`road ${r.id}: fewer than 2 points`);
    else if (polylineLength(r.points) < 0.01) errors.push(`road ${r.id}: zero length`);
    if (!(r.width > 0) || !finite(r.width)) errors.push(`road ${r.id}: bad width`);
    else if (r.width > 40) warnings.push(`road ${r.id} (${r.name ?? r.highway}): width ${r.width} m is unusually wide`);
    r.points.forEach(([x, y], i) => {
      if (!finite(x) || !finite(y)) errors.push(`road ${r.id}: non-finite point`);
      else if (Math.abs(x) > H + tol || Math.abs(y) > H + tol) errors.push(`road ${r.id}: point (${x}, ${y}) outside the ${H} m window`);
      const q = r.points[i - 1];
      if (q && q[0] === x && q[1] === y) errors.push(`road ${r.id}: repeated consecutive point at index ${i}`);
    });
  }
  for (const b of world.buildings) {
    dup('building', b.id);
    if (!sourceIds.has(b.sourceId)) errors.push(`building ${b.id}: unknown source`);
    if (b.footprint.length < 3) { errors.push(`building ${b.id}: fewer than 3 footprint points`); continue; }
    let area = 0;
    b.footprint.forEach(([x, y], i) => {
      const [x2, y2] = b.footprint[(i + 1) % b.footprint.length];
      area += x * y2 - x2 * y;
      if (!finite(x) || !finite(y)) errors.push(`building ${b.id}: non-finite point`);
    });
    area = Math.abs(area) / 2;
    if (area < 4) errors.push(`building ${b.id}: footprint area ${area.toFixed(1)} m2 is implausibly small`);
    else if (area > 20000) warnings.push(`building ${b.id} (${b.name ?? 'unnamed'}): footprint ${area.toFixed(0)} m2 is unusually large`);
    if (!(b.height > 0) || !finite(b.height)) errors.push(`building ${b.id}: bad height`);
    else if (b.height > 250) warnings.push(`building ${b.id} (${b.name ?? 'unnamed'}): height ${b.height} m is implausible for Abuja; check the OSM tag`);
  }
  for (const j of world.junctions ?? []) {
    dup('junction', j.id);
    if (!finite(j.x) || !finite(j.y)) errors.push(`junction ${j.id}: non-finite position`);
    else if (Math.abs(j.x) > H + tol || Math.abs(j.y) > H + tol) errors.push(`junction ${j.id}: outside the ${H} m window`);
  }
  for (const l of world.landmarks ?? []) {
    dup('landmark', l.id);
    if (!finite(l.x) || !finite(l.y)) errors.push(`landmark ${l.id}: non-finite position`);
  }

  lines.push('');
  lines.push(`Roads: ${world.roads.length} segment(s) from ${new Set(world.roads.map((r) => r.osmId)).size} OSM way(s)`);
  lines.push(`Buildings: ${world.buildings.length}   Landmarks: ${world.landmarks.length}   Junctions (clustered): ${world.junctions?.length ?? 0}`);
  const wEst = world.roads.filter((r) => r.widthConfidence !== 'verified').length;
  const hEst = world.buildings.filter((b) => b.heightConfidence !== 'verified').length;
  lines.push(`Road widths from OSM tags: ${world.roads.length - wEst}; estimated: ${wEst}`);
  lines.push(`Building heights from OSM tags: ${world.buildings.length - hEst}; estimated: ${hEst}`);

  // Junction order along each named road, way by way: a real road can loop or branch, so the only honest order is the
  // order in which ONE way's own geometry meets each junction. A junction is listed on a way when it lies within 15 m of it
  // (a dual-carriageway junction's centre sits between the two carriageways).
  const byName = new Map();
  for (const r of world.roads) if (r.name) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  for (const [name, segs] of byName) {
    const js = (world.junctions ?? []).filter((j) => j.roads.includes(name) && j.roads.length > 1);
    if (js.length < 1) continue;
    lines.push(`Junctions along ${name} (${segs.length} segment(s), ${segs.reduce((s, r) => s + polylineLength(r.points), 0).toFixed(0)} m in this window):`);
    let printed = 0;
    for (const seg of segs) {
      const hits = js
        .map((j) => ({ j, ...nearestOnPolyline(seg.points, j.x, j.y) }))
        .filter((h) => h.dist <= 15)
        .sort((p, q) => p.along - q.along);
      if (!hits.length) continue;
      lines.push(`  ${seg.id} (${polylineLength(seg.points).toFixed(0)} m${seg.oneway ? ', one-way' : ''}):`);
      for (const h of hits) {
        if (printed++ >= MAX_ORDER_LINES) { lines.push('  ... (more omitted)'); break; }
        lines.push(`    ${h.along.toFixed(0).padStart(5)} m  meets ${h.j.roads.filter((n) => n !== name).join(', ') || '(unnamed road)'}  [${h.j.id}]`);
      }
      if (printed >= MAX_ORDER_LINES) break;
    }
  }
  return { errors, warnings, lines };
}
