/**
 * Checks a built world against the rules the grey-box depends on. Used by build-world.mjs and its tests.
 * Returns { errors: string[], lines: string[] } where `lines` is a human-readable report.
 */
const finite = (n) => Number.isFinite(n);

export function validateBuilt(world, params) {
  const errors = [];
  const lines = [];
  const H = params.halfSizeMetres;
  const tol = 0.01;

  if (!world.sources?.length) errors.push('no sources recorded');
  const sourceIds = new Set((world.sources ?? []).map((s) => s.id));
  for (const s of world.sources ?? []) if (!s.licence || !s.retrieved) errors.push(`source ${s.id} lacks licence or retrieval date`);

  for (const r of world.roads) {
    if (!sourceIds.has(r.sourceId)) errors.push(`road ${r.id}: unknown source`);
    if (r.points.length < 2) errors.push(`road ${r.id}: fewer than 2 points`);
    if (!(r.width > 0)) errors.push(`road ${r.id}: bad width`);
    for (const [x, y] of r.points) {
      if (!finite(x) || !finite(y)) errors.push(`road ${r.id}: non-finite point`);
      else if (Math.abs(x) > H + tol || Math.abs(y) > H + tol) errors.push(`road ${r.id}: point (${x}, ${y}) outside the ${H} m window`);
    }
  }
  for (const b of world.buildings) {
    if (!sourceIds.has(b.sourceId)) errors.push(`building ${b.id}: unknown source`);
    let area = 0;
    b.footprint.forEach(([x, y], i) => {
      const [x2, y2] = b.footprint[(i + 1) % b.footprint.length];
      area += x * y2 - x2 * y;
      if (!finite(x) || !finite(y)) errors.push(`building ${b.id}: non-finite point`);
    });
    area = Math.abs(area) / 2;
    if (area < 4) errors.push(`building ${b.id}: footprint area ${area.toFixed(1)} m2 is implausibly small`);
    if (!(b.height > 0)) errors.push(`building ${b.id}: bad height`);
  }

  lines.push('');
  lines.push(`Roads: ${world.roads.length} segment(s) from ${new Set(world.roads.map((r) => r.osmId)).size} OSM way(s)`);
  lines.push(`Buildings: ${world.buildings.length}   Landmarks: ${world.landmarks.length}   Junctions: ${world.junctions?.length ?? 0}`);
  const wEst = world.roads.filter((r) => r.widthConfidence !== 'verified').length;
  const hEst = world.buildings.filter((b) => b.heightConfidence !== 'verified').length;
  lines.push(`Road widths from OSM tags: ${world.roads.length - wEst}; estimated: ${wEst}`);
  lines.push(`Building heights from OSM tags: ${world.buildings.length - hEst}; estimated: ${hEst}`);

  // Junction order along each named road: which crossing roads are met, and in what order.
  const byName = new Map();
  for (const r of world.roads) if (r.name) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  for (const [name, segs] of byName) {
    const js = (world.junctions ?? []).filter((j) => j.roads.includes(name) && j.roads.length > 1);
    if (js.length < 2) continue;
    // Order along the road's main direction.
    const pts = segs.flatMap((s) => s.points);
    let a = pts[0], b = pts[0], best = -1;
    for (const p of pts) for (const q of pts) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > best) { best = d; a = p; b = q; } }
    const ux = (b[0] - a[0]) / (best || 1), uy = (b[1] - a[1]) / (best || 1);
    const s = (j) => (j.x - a[0]) * ux + (j.y - a[1]) * uy;
    const ordered = [...js].sort((p, q) => s(p) - s(q));
    lines.push(`Junction order along ${name} (${best.toFixed(0)} m in this window):`);
    ordered.forEach((j, i) => lines.push(`  ${i + 1}. ${(s(j) - s(ordered[0])).toFixed(0).padStart(4)} m  meets ${j.roads.filter((n) => n !== name).join(', ') || '(unnamed road)'}  [${j.id}]`));
  }
  return { errors, lines };
}
