import React, { useMemo, useSyncExternalStore } from 'react';
import { streetLayout, subscribeStreetLayout } from '../world/streetlife/physics';
import { SECTION, streetYaw, worldToStreet } from '../world/streetlife/layout';
import { currentRouteStep, useTestRoute } from '../world/streetlife/testRoute';
import { jobObjective, useEconomy } from '../gameplay/demoEconomy';
import { isInside } from '../world/buildings/enterable';
import { MAMA_CHIDI } from '../world/buildings/mamaChidi';
import { RESTAURANT } from '../world/buildings/restaurant';
import { HOME_GATE, STARTER_HOME } from '../world/buildings/starterHome';
import { ESTATE_ADDITIONS } from '../world/buildings/estateAdditions';
import { useGuidance } from '../world/navigation';
import { useWaypoint } from '../world/waypoint';
import { abujaToEstate } from '../world/link/abujaLink';
import { mapRotation } from './map/mapRotation';
import { ESTATE_ROADS, ESTATE_WALLS, LINK_OUTER, MAIN_STREET_END, R1, estateRoadNameAt, ringCentreline } from '../world/streetlife/estateRoads';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  rotationY: number;
  size?: number;
  headingUp?: boolean;
}

/**
 * Minimap drawn from the registered street layout —
 * the same boxes the collision uses — so it always matches the world.
 */
const VIEW = 30; // metres from centre to edge
/** Home marker: at the gate, on the street side. */
const HOME_MARK = { s: (HOME_GATE.s0 + HOME_GATE.s1) / 2, u: SECTION.fenceU - 0.6 };

const FILL: Record<string, string> = {
  Residence: '#c9b48f',
  'Commercial building': '#d7cdb8',
  "Mama Chidi's shop": '#00b46a',
  'Your starter home': '#4f9fd8',
  'Compound fence': '#1b1b1b',
  'Parked car': '#5c6670',
  Car: '#3c444c',
};

export const Minimap: React.FC<MinimapProps> = ({ playerX, playerZ, rotationY, size = 104, headingUp = false }) => {
  const layout = useSyncExternalStore(subscribeStreetLayout, () => streetLayout, () => streetLayout);
  const route = useTestRoute();
  const target = currentRouteStep(route);
  const econ = useEconomy();

  const { s, u } = worldToStreet(playerX, playerZ);
  const scale = size / (2 * VIEW);
  const mid = size / 2;
  const toMap = (ss: number, uu: number) => [(uu - u) * scale + mid, -(ss - s) * scale + mid] as const;
  const heading = Math.PI + streetYaw(s) - rotationY;
  const rotation = mapRotation(headingUp ? -heading : 0, size);
  const toScreen = (ss: number, uu: number) => rotation.point(...toMap(ss, uu));

  const statics = useMemo(() => {
    const boxes = (layout?.boxes ?? []).filter((b) => FILL[b.label]);
    return boxes;
  }, [layout]);

  // Ground bands along the main street (it ends at the roundabout approach).
  const bands: [number, number, string][] = [
    [SECTION.sidewalkLeftOuter, -5.6, '#a8957a'],
    [-5.0, SECTION.road[1], '#3d4248'],
    [SECTION.sidewalkRight[0], SECTION.sidewalkRight[1], '#a8957a'],
    [SECTION.apron[0], SECTION.commercialFrontU, '#8e877c'],
  ];

  // Target markers: green = test route, amber = delivery job. Off-map targets get an edge arrow.
  const marker = (t: { s: number; u: number } | null | undefined, color: string, key: string): React.ReactNode => {
    if (!t) return null;
    const [tx, ty] = toScreen(t.s, t.u);
    if (Math.hypot(tx - mid, ty - mid) < mid - 6) {
      return <circle key={key} cx={tx} cy={ty} r={4.5} fill={color} stroke="#fff" strokeWidth={1.5} />;
    }
    const ang = Math.atan2(ty - size / 2, tx - size / 2);
    const r = size / 2 - 7;
    return (
      <g key={key} transform={`translate(${size / 2 + Math.cos(ang) * r},${size / 2 + Math.sin(ang) * r}) rotate(${(ang * 180) / Math.PI + 90})`}>
        <path d="M0,-6 L5,4 L-5,4 Z" fill={color} stroke="#fff" strokeWidth={1} />
      </g>
    );
  };
  const targetEl = [marker(target, '#00d67d', 'route'), marker(jobObjective(econ)?.target, '#f5a623', 'job')];
  // route guidance and the destination marker (Abuja frame → estate street frame)
  const guide = useGuidance(), wp = useWaypoint();
  const toStreetMap = (X: number, Z: number) => { const [x, z] = abujaToEstate(X, Z); const st = worldToStreet(x, z); return toMap(st.s, st.u); };
  const routeEl = guide ? <path key="route" d={guide.points.map(([X, Z], i) => { const [px, py] = toStreetMap(X, Z); return `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`; }).join('')} fill="none" stroke="#3b82f6" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} data-testid="route-line" /> : null;
  const wpEl = wp ? marker((() => { const [x, z] = abujaToEstate(wp.x, wp.z); return worldToStreet(x, z); })(), '#ef4444', 'wp') : null;
  // Home marker at the gate (edge arrow when off-map, like other markers).
  const [hx, hy] = toScreen(HOME_MARK.s, HOME_MARK.u);
  const homeEl =
    Math.hypot(hx - mid, hy - mid) < mid - 7 ? (
      <g key="home" transform={`translate(${hx},${hy})`} aria-label="Your home">
        <circle r={6} fill="#1d4f7a" stroke="#fff" strokeWidth={1.3} />
        <path d="M0,-3.6 L3.4,-0.6 L2.3,-0.6 L2.3,3 L-2.3,3 L-2.3,-0.6 L-3.4,-0.6 Z" fill="#fff" />
      </g>
    ) : (
      marker(HOME_MARK, '#4f9fd8', 'home')
    );

  return (
    <div
      aria-label="Minimap"
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        overflow: 'hidden',
        border: '2px solid rgba(0, 214, 125, 0.55)',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.6)',
        background: '#55604a',
        flexShrink: 0,
      }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <g transform={rotation.transform} data-testid={headingUp ? 'minimap-roads' : undefined}>
        {bands.map(([u0, u1, c]) => {
          const [x0, yEnd] = toMap(MAIN_STREET_END, u0);
          const [x1] = toMap(s, u1);
          const yTop = Math.max(-size, yEnd), yBottom = Math.min(2 * size, toMap(-40, u0)[1]);
          return <rect key={c + u0} x={x0} y={yTop} width={Math.max(0, x1 - x0)} height={Math.max(0, yBottom - yTop)} fill={c} />;
        })}
        {/* the estate roads (footway under the carriageway), the roundabout and the estate's walls */}
        {ESTATE_ROADS.map((r) => {
          const d = r.centreline.map(([ss, uu], i) => { const [px, py] = toMap(ss, uu); return `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`; }).join('');
          const bulb = r.bulb ? toMap(r.bulb.s, r.bulb.u) : null;
          return (
            <g key={r.id}>
              <path d={d} fill="none" stroke="#a8957a" strokeWidth={(r.half + r.footway) * 2 * scale} strokeLinejoin="round" />
              {bulb && <circle cx={bulb[0]} cy={bulb[1]} r={(r.bulb!.r + r.footway) * scale} fill="#a8957a" />}
              <path d={d} fill="none" stroke="#3d4248" strokeWidth={r.half * 2 * scale} strokeLinejoin="round" />
              {bulb && <circle cx={bulb[0]} cy={bulb[1]} r={r.bulb!.r * scale} fill="#3d4248" />}
            </g>
          );
        })}
        {(() => {
          const [cx, cy] = toMap(R1.s, R1.u);
          if (Math.hypot(cx - mid, cy - mid) > size + R1.ring * 2 * scale) return null;
          const ring = ringCentreline(4).map(([ss, uu], i) => { const [px, py] = toMap(ss, uu); return `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`; }).join('') + 'Z';
          return (
            <g key="ring">
              <path d={ring} fill="none" stroke="#a8957a" strokeWidth={(R1.half + R1.footway) * 2 * scale} />
              <path d={ring} fill="none" stroke="#3d4248" strokeWidth={R1.half * 2 * scale} />
              <circle cx={cx} cy={cy} r={R1.island * scale} fill="#55604a" />
            </g>
          );
        })()}
        {ESTATE_WALLS.map((w, i) => {
          const [x0, y1] = toMap(w.s0, w.u0);
          const [x1, y0] = toMap(w.s1, w.u1);
          if (x1 < 0 || x0 > size || y1 < 0 || y0 > size) return null;
          return <rect key={'w' + i} x={x0} y={y0} width={Math.max(1, x1 - x0)} height={Math.max(1, y1 - y0)} fill="#1b1b1b" />;
        })}
        {statics.map((b, i) => {
          const [x0, y1] = toMap(b.s0, b.u0);
          const [x1, y0] = toMap(b.s1, b.u1);
          if (x1 < 0 || x0 > size || y1 < 0 || y0 > size) return null;
          return <rect key={i} x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={FILL[b.label]} rx={0.5} />;
        })}
        {routeEl}
        </g>
        {homeEl}
        {targetEl}
        {wpEl}
        <g transform={`translate(${mid},${mid}) rotate(${headingUp ? 0 : (heading * 180) / Math.PI})`} data-testid={headingUp ? 'minimap-player' : undefined}>
          <path d="M0,-7 L5,5 L0,2.5 L-5,5 Z" fill="#ffffff" stroke="#0b1118" strokeWidth={1.2} />
        </g>
        {!headingUp && <text x={size / 2} y={10} textAnchor="middle" fontSize={8} fill="rgba(255,255,255,0.75)" fontFamily="system-ui">
          ▲ street
        </text>}
      </svg>
    </div>
  );
};

/** Human-readable place name for the player's position (HUD location line). */
export function locationName(x: number, z: number): string {
  const { s, u } = worldToStreet(x, z);
  const estateRoad = estateRoadNameAt(s, u);
  if (estateRoad) return estateRoad;
  if (s < -36.5) return u >= LINK_OUTER.u0 && u <= LINK_OUTER.u1 ? 'Abuja Estate Road' : 'Estate grounds';
  // not the estate's name again: the HUD line already reads "Wuse II · Abuja Estate · <this>"
  if (s > MAIN_STREET_END + 1 || u < -31 || u > 31) return 'Estate grounds';
  if (isInside(MAMA_CHIDI, s, u)) return "Inside Mama Chidi's shop";
  if (isInside(RESTAURANT, s, u)) return "Inside Iya Bisi's Kitchen";
  if (isInside(STARTER_HOME, s, u)) return 'Inside your home';
  const added = ESTATE_ADDITIONS.find((d) => isInside(d.room, s, u));
  if (added) return 'Inside ' + added.name;
  if (u < SECTION.fenceU - 0.3 && s > HOME_GATE.s0 - 4 && s < HOME_GATE.s1 + 7) return 'Your front yard';
  if (u < -5.6 && Math.abs(s - (HOME_GATE.s0 + HOME_GATE.s1) / 2) < 3) return 'By your home (No. 12)';
  if (u < -5.6) return Math.abs(s - -25.6) < 6 ? "By Mama Chidi's shop" : 'West sidewalk';
  if (u < -4.7) return 'Kerb & drain';
  if (u <= SECTION.road[1]) return 'Carriageway';
  if (u <= SECTION.sidewalkRight[1]) return 'East sidewalk';
  if (u < SECTION.commercialFrontU) return 'Parking apron';
  return s > 150 ? 'Shop fronts' : 'Shop arcade';
}
