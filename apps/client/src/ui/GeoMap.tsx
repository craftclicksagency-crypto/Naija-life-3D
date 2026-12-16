import React, { useId, useMemo } from 'react';
import { closestOnRoad, type DistrictMap, type MapRoad } from '../world/mapData';
import type { Waypoint } from '../world/waypoint';
import type { Guidance } from '../world/navigation';
import { mapRotation } from './map/mapRotation';

type XZ = [number, number];

interface GeoMapProps {
  map: DistrictMap;
  /** Map centre (world metres, NL-WUSE2-TM: x east, z south). */
  centre: XZ;
  /** Half-width of the view in metres. */
  view: number;
  size: number;
  player: { x: number; z: number; rotationY: number } | null;
  waypoint: Waypoint | null;
  /** Route guidance (drawn under the markers). */
  guidance?: Guidance | null;
  circular?: boolean;
  headingUp?: boolean;
  /** Street names drawn (nearest to the centre first). */
  maxLabels?: number;
  showMarkers?: boolean;
  showExits?: boolean;
  /** Tap on the map: world position of the tap. */
  onPick?: (x: number, z: number) => void;
  /** Cars to show (the booked ride on its way or under way), world position and heading. */
  cars?: { x: number; z: number; yaw: number; label: string }[];
}

const ROAD_FILL = '#3d4248';
const WALK_FILL = '#a8957a';

/**
 * Map of a geographic district from the published map data (OSM road centrelines and
 * names, data bounds, place markers). The area outside the district's data is shaded as unmapped.
 */
export const GeoMap: React.FC<GeoMapProps> = ({ map, centre, view, size, player, waypoint, guidance = null, circular = false, headingUp = false, maxLabels = 2, showMarkers = true, showExits = false, onPick, cars = [] }) => {
  const scale = size / (2 * view);
  const mid = size / 2;
  const rotation = mapRotation(headingUp && player ? player.rotationY - Math.PI : 0, size);
  const bearing = rotation.degrees;
  const toScreen = (x: number, z: number) => rotation.point((x - centre[0]) * scale + mid, (z - centre[1]) * scale + mid);
  // Roads, the unmapped shade, street labels and the route are drawn in map coordinates (metres × scale)
  // inside one group moved by the centre: following the player changes only that group's transform,
  // not every path (the minimap updates ten times a second while the player moves).
  const tx = size / 2 - centre[0] * scale, ty = size / 2 - centre[1] * scale;
  const paths = useMemo(() => map.roads.map((r) => r.points.map(([x, z], i) => `${i ? 'L' : 'M'}${(x * scale).toFixed(1)},${(z * scale).toFixed(1)}`).join('')), [map, scale]);
  const route = useMemo(() => (guidance ? guidance.points.map(([x, z], i) => `${i ? 'L' : 'M'}${(x * scale).toFixed(1)},${(z * scale).toFixed(1)}`).join('') : null), [guidance, scale]);
  const boxes = useMemo(() => map.roads.map((r) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of r.points) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    return [x0, z0, x1, z1] as const;
  }), [map]);
  const pad = view * 1.1;
  const visibleAt = (cx: number, cz: number) => map.roads.map((_, i) => i).filter((i) => {
    const b = boxes[i];
    return b[2] > cx - pad && b[0] < cx + pad && b[3] > cz - pad && b[1] < cz + pad;
  });

  // Street labels along the road, upright, nearest streets first. Each label tries points along its
  // road (closest to the centre first) and takes the first that overlaps no label already placed.
  // They are placed again only when the centre has moved an eighth of the view (and move with the map
  // in between), so label placement does not run on every update.
  const qStep = view / 8, qx = Math.round(centre[0] / qStep) * qStep, qz = Math.round(centre[1] / qStep) * qStep;
  const labels = useMemo(() => {
    const labels: { name: string; x: number; y: number; deg: number }[] = [];
    const centre: XZ = [qx, qz];
    const sx = (x: number) => (x - qx) * scale + size / 2, sy = (z: number) => (z - qz) * scale + size / 2;
    const visible = visibleAt(qx, qz).map((i) => map.roads[i]);
    if (maxLabels > 0) {
      const font0 = Math.max(7, Math.min(11, size / 26));
      const byName = new Map<string, MapRoad[]>();
      for (const r of visible) if (r.name) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
      const order = [...byName.entries()]
        .map(([name, rs]) => ({ name, rs, dist: Math.min(...rs.map((r) => closestOnRoad(r, centre[0], centre[1]).dist)) }))
        .filter((n) => n.dist < view * 0.8)
        .sort((a, b) => a.dist - b.dist);
      const placed: { x: number; y: number; r: number }[] = [];
      const step = view / 6;
      for (const n of order) {
        if (labels.length >= maxLabels) break;
        const half = n.name.length * font0 * 0.29, rad = font0 * 0.55;
        const cands: { p: XZ; dir: XZ; d: number }[] = [];
        for (const r of n.rs) {
          const c = closestOnRoad(r, centre[0], centre[1]);
          cands.push({ p: c.p, dir: c.dir, d: c.dist });
          for (let i = 1; i < r.points.length; i++) {
            const a = r.points[i - 1], b = r.points[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            if (Math.max(a[0], b[0]) < centre[0] - view || Math.min(a[0], b[0]) > centre[0] + view || Math.max(a[1], b[1]) < centre[1] - view || Math.min(a[1], b[1]) > centre[1] + view) continue;
            for (let t = step / 2; t < len; t += step) {
              const p: XZ = [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len];
              cands.push({ p, dir: [(b[0] - a[0]) / len, (b[1] - a[1]) / len], d: Math.hypot(p[0] - centre[0], p[1] - centre[1]) });
            }
          }
        }
        cands.sort((a, b) => a.d - b.d);
        for (const c of cands) {
          const x = sx(c.p[0]), y = sy(c.p[1]);
          const ux = c.dir[0], uy = c.dir[1];
          // the label as a row of circles along the road
          const k = Math.max(1, Math.ceil(half / rad));
          const circles = Array.from({ length: 2 * k + 1 }, (_, i) => ({ x: x + ux * ((i - k) * half) / k, y: y + uy * ((i - k) * half) / k, r: rad }));
          const inside = circles.every((q) => (circular ? Math.hypot(q.x - size / 2, q.y - size / 2) < size / 2 - 3 : q.x > 2 && q.x < size - 2 && q.y > 2 && q.y < size - 2));
          if (!inside || circles.some((q) => placed.some((o) => Math.hypot(q.x - o.x, q.y - o.y) < q.r + o.r))) continue;
          let deg = (Math.atan2(uy, ux) * 180) / Math.PI;
          if (deg > 90) deg -= 180;
          if (deg < -90) deg += 180;
          labels.push({ name: n.name, x: c.p[0] * scale, y: c.p[1] * scale, deg });
          placed.push(...circles);
          break;
        }
      }
    }
    return labels;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, view, size, scale, maxLabels, circular, qx, qz]);

  // Road paths stay cached as the player moves and turns.
  const roadLayer = useMemo(() => (
    <>
      {map.roads.map((r, i) => <path key={`w${i}`} d={paths[i]} fill="none" stroke={WALK_FILL} strokeWidth={Math.max(2, (r.widthM + 5) * scale)} strokeLinecap="round" strokeLinejoin="round" />)}
      {map.roads.map((r, i) => <path key={`r${i}`} d={paths[i]} fill="none" stroke={ROAD_FILL} strokeWidth={Math.max(1.4, r.widthM * scale)} strokeLinecap="round" strokeLinejoin="round" />)}
    </>
  ), [map, paths, scale]);
  const font = Math.max(7, Math.min(11, size / 26));
  const labelLayer = useMemo(() => (
    <>
      {labels.map((l) => {
        const upsideDown = Math.cos((l.deg + bearing) * Math.PI / 180) < 0;
        return (
          <text key={l.name} x={l.x} y={l.y} transform={`rotate(${l.deg + (upsideDown ? 180 : 0)} ${l.x} ${l.y})`} textAnchor="middle" dominantBaseline="middle" fontSize={font} fontWeight={700} fill="#fff" stroke="rgba(0,0,0,0.75)" strokeWidth={2.4} paintOrder="stroke" fontFamily="system-ui" style={{ pointerEvents: 'none' }}>
            {l.name}
          </text>
        );
      })}
    </>
  ), [labels, font, bearing]);

  const inView = (x: number, y: number, m: number) => (circular ? Math.hypot(x - size / 2, y - size / 2) < size / 2 - m : x > m && x < size - m && y > m && y < size - m);
  const edgeArrow = (x: number, y: number, colour: string, key: string) => {
    const ang = Math.atan2(y - size / 2, x - size / 2), r = size / 2 - 7;
    return (
      <g key={key} transform={`translate(${size / 2 + Math.cos(ang) * r},${size / 2 + Math.sin(ang) * r}) rotate(${(ang * 180) / Math.PI + 90})`}>
        <path d="M0,-6 L5,4 L-5,4 Z" fill={colour} stroke="#fff" strokeWidth={1} />
      </g>
    );
  };

  const b = map.bounds;
  // marker and route are in the Abuja frame (= Wuse II world coordinates): drawn wherever they are
  const wp = waypoint;
  const clipId = useId();
  const [northX, northY] = rotation.point(mid, 10);
  const outerPad = rotation.transform ? size / 2 : 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={{ display: 'block', cursor: onPick ? 'crosshair' : undefined, touchAction: 'manipulation' }}
      onClick={onPick ? (e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        const px = ((e.clientX - r.left) / r.width) * size, py = ((e.clientY - r.top) / r.height) * size;
        const [x, y] = rotation.point(px, py, true);
        onPick((x - mid) / scale + centre[0], (y - mid) / scale + centre[1]);
      } : undefined}
    >
      {circular && <defs><clipPath id={clipId}><circle cx={size / 2} cy={size / 2} r={size / 2} /></clipPath></defs>}
      <g clipPath={circular ? `url(#${clipId})` : undefined}>
        <rect width={size} height={size} fill="#55604a" />
        <g transform={`${rotation.transform ?? ''} translate(${tx.toFixed(1)},${ty.toFixed(1)})`} data-testid={headingUp ? 'minimap-roads' : undefined}>
        {roadLayer}
        {/* Unmapped: outside the district's data */}
        <path d={`M${(-outerPad - tx).toFixed(1)},${(-outerPad - ty).toFixed(1)}h${size + 2 * outerPad}v${size + 2 * outerPad}h${-(size + 2 * outerPad)}Z M${b.min[0] * scale},${b.min[1] * scale}H${b.max[0] * scale}V${b.max[1] * scale}H${b.min[0] * scale}Z`} fill="rgba(14,18,14,0.62)" fillRule="evenodd" />
        <rect x={b.min[0] * scale} y={b.min[1] * scale} width={(b.max[0] - b.min[0]) * scale} height={(b.max[1] - b.min[1]) * scale} fill="none" stroke="rgba(0,214,125,0.7)" strokeDasharray="4 3" strokeWidth={1.2} />
        {labelLayer}
        {route && (
          <path d={route} fill="none" stroke="#3b82f6" strokeWidth={Math.max(2.5, 3.2 * scale)} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} data-testid="route-line" />
        )}
        </g>
        {showExits && map.exits.map((e, i) => {
          const [x, y] = toScreen(e.x, e.z);
          return <circle key={`x${i}`} cx={x} cy={y} r={3} fill="none" stroke="#e5e7eb" strokeWidth={1.2}>
            <title>{`${e.road ?? 'Road'} continues ${e.side} (not built yet)`}</title>
          </circle>;
        })}
        {showMarkers && map.markers.map((m) => {
          const [x, y] = toScreen(m.x, m.z);
          return inView(x, y, 4) ? (
            <circle key={m.id} cx={x} cy={y} r={Math.max(3.5, size / 40)} fill={m.colour} stroke="#fff" strokeWidth={1.3}><title>{m.label}</title></circle>
          ) : null;
        })}
        {wp && (() => {
          const [x, y] = toScreen(wp.x, wp.z);
          return inView(x, y, 7) ? (
            <g key="wp" transform={`translate(${x},${y})`} aria-label={`Marker: ${wp.label}`}>
              <path d="M0,0 C-5,-6 -6,-9 -6,-11 A6,6 0 1 1 6,-11 C6,-9 5,-6 0,0 Z" fill="#ef4444" stroke="#fff" strokeWidth={1.3} />
              <circle cy={-11} r={2.2} fill="#fff" />
            </g>
          ) : edgeArrow(x, y, '#ef4444', 'wp-edge');
        })()}
        {cars.map((c, i) => {
          const [x, y] = toScreen(c.x, c.z);
          return <g key={`car${i}`} transform={`translate(${x},${y}) rotate(${((Math.PI - c.yaw) * 180) / Math.PI + bearing})`} aria-label={c.label} data-testid="map-ride-car">
            <rect x={-3.5} y={-6} width={7} height={12} rx={2} fill="#22c55e" stroke="#fff" strokeWidth={1.2} /><title>{c.label}</title>
          </g>;
        })}
        {player && (() => {
          const [x, y] = toScreen(player.x, player.z);
          const heading = headingUp ? 0 : ((Math.PI - player.rotationY) * 180) / Math.PI;
          return <g transform={`translate(${x},${y}) rotate(${heading})`} data-testid={headingUp ? 'minimap-player' : undefined}>
            <path d="M0,-7 L5,5 L0,2.5 L-5,5 Z" fill="#ffffff" stroke="#0b1118" strokeWidth={1.2} />
          </g>;
        })()}
        <text x={northX} y={northY} textAnchor="middle" dominantBaseline="middle" fontSize={8} fontWeight={700} fill="rgba(255,255,255,0.85)" fontFamily="system-ui">N</text>
      </g>
    </svg>
  );
};
