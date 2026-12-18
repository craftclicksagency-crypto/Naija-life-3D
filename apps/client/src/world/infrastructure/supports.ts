/** Piers (plinth, columns, hammerhead crosshead, bearings, downpipe, buried footings) and abutments. */
import type { ContractSupport } from './contract.ts';
import { box, column, type KitMeshes, type XZ } from './meshData.ts';

const SIDES = [16, 8, 4] as const;

export function support(M: KitMeshes, p: ContractSupport, lod: 0 | 1 | 2, D: Record<string, number>) {
  const u: XZ = [p.lineDir[0], p.lineDir[1]], v: XZ = [-u[1], u[0]], soffit = p.deckM - p.depthM, g = p.groundM, len = p.lineHalfM * 2;
  if (p.kind === 'abutment') {
    // up to the underside of the slab's edge; the girders' ends are inside it
    box(M.concrete, p.x, p.z, u, len, D.abutmentM, g - 0.5, p.deckM - D.fasciaM - 0.01, { top: false, shade: [0.72, 0.95] });
    if (lod === 0) box(M.foundation, p.x, p.z, u, len + 1, D.footingM, g - 0.5 - D.footingDepthM, g - 0.5, { bottom: true });
    return;
  }
  const pad = lod === 0 ? 0.14 : 0, top = soffit - pad, under = top - D.crossheadM, plinth = g + D.plinthM, r = p.columnM / 2;
  const c = p.columns as XZ[], spread = c.length > 1 ? Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) : 0;
  box(M.concrete, p.x, p.z, u, len, p.columnM + 0.15, under, top, { lu0: Math.max(p.columnM, len - (c.length > 1 ? 1.8 : 2.4)), bottom: lod < 2, top: lod === 0, shade: [0.88, 0.94] });
  if (lod < 2) box(M.concrete, p.x, p.z, u, spread + p.columnM + 0.7, p.columnM + 0.4, g - 0.5, plinth, { shade: [0.62, 0.92] }); // also protects the columns from traffic
  for (const q of c) {
    column(M.concrete, q[0], q[1], r, r, lod < 2 ? plinth : g - 0.5, under, SIDES[lod], [0.95, 0.8]);
    if (lod === 0) {
      box(M.foundation, q[0], q[1], u, D.footingM, D.footingM, g - 0.5 - D.footingDepthM, g - 0.5, { bottom: true });
      column(M.steel, q[0] + v[0] * (r + 0.07), q[1] + v[1] * (r + 0.07), 0.07, 0.07, plinth, under, 6, [0.55, 0.55]); // the deck's drain
    }
  }
  if (pad) for (const t of c.length > 1 ? [-0.8, -0.27, 0.27, 0.8] : [-0.5, 0.5]) box(M.steel, p.x + u[0] * p.lineHalfM * t, p.z + u[1] * p.lineHalfM * t, u, 0.55, 0.55, top, soffit, { top: false, shade: [0.4, 0.4] });
}
