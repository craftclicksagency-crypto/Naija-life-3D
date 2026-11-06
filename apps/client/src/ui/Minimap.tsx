import React, { useMemo, useSyncExternalStore } from 'react';
import { streetLayout, subscribeStreetLayout } from '../world/streetlife/physics';
import { SECTION, streetYaw, worldToStreet } from '../world/streetlife/layout';
import { currentRouteStep, useTestRoute } from '../world/streetlife/testRoute';
import { jobObjective, useEconomy } from '../gameplay/demoEconomy';
import { isInside } from '../world/buildings/enterable';
import { MAMA_CHIDI } from '../world/buildings/mamaChidi';
import { RESTAURANT } from '../world/buildings/restaurant';
import { HOME_GATE, STARTER_HOME } from '../world/buildings/starterHome';
import { useGuidance } from '../world/navigation';
import { useWaypoint } from '../world/waypoint';
import { abujaToEstate } from '../world/link/abujaLink';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  rotationY: number;
  size?: number;
}

/**
 * Street-aligned minimap (ahead = up) drawn from the registered street layout —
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

export const Minimap: React.FC<MinimapProps> = ({ playerX, playerZ, rotationY, size = 104 }) => {
  const layout = useSyncExternalStore(subscribeStreetLayout, () => streetLayout, () => streetLayout);
  const route = useTestRoute();
  const target = currentRouteStep(route);
  const econ = useEconomy();

  const { s, u } = worldToStreet(playerX, playerZ);
  const scale = size / (2 * VIEW);
  // Map coords: x = u, y = -s (screen up = ahead)
  const toScreen = (ss: number, uu: number) => [(uu - u) * scale + size / 2, -(ss - s) * scale + size / 2] as const;

  const statics = useMemo(() => {
    const boxes = (layout?.boxes ?? []).filter((b) => FILL[b.label]);
    return boxes;
  }, [layout]);

  // Ground bands across the whole street.
  const bands: [number, number, string][] = [
    [SECTION.sidewalkLeftOuter, -5.6, '#a8957a'],
    [-5.0, SECTION.road[1], '#3d4248'],
    [SECTION.sidewalkRight[0], SECTION.sidewalkRight[1], '#a8957a'],
    [SECTION.apron[0], SECTION.commercialFrontU, '#8e877c'],
  ];

  // Heading relative to the street, clockwise from screen-up.
  const heading = Math.PI + streetYaw(s) - rotationY;

  // Target markers: green = test route, amber = delivery job. Off-map targets get an edge arrow.
  const marker = (t: { s: number; u: number } | null | undefined, color: string, key: string): React.ReactNode => {
    if (!t) return null;
    const [tx, ty] = toScreen(t.s, t.u);
    if (tx > 6 && tx < size - 6 && ty > 6 && ty < size - 6) {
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
  const toStreetScreen = (X: number, Z: number) => { const [x, z] = abujaToEstate(X, Z); const st = worldToStreet(x, z); return toScreen(st.s, st.u); };
  const routeEl = guide ? <path key="route" d={guide.points.map(([X, Z], i) => { const [px, py] = toStreetScreen(X, Z); return `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`; }).join('')} fill="none" stroke="#3b82f6" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} data-testid="route-line" /> : null;
  const wpEl = wp ? marker((() => { const [x, z] = abujaToEstate(wp.x, wp.z); return worldToStreet(x, z); })(), '#ef4444', 'wp') : null;
  // Home marker at the gate (edge arrow when off-map, like other markers).
  const [hx, hy] = toScreen(HOME_MARK.s, HOME_MARK.u);
  const homeEl =
    hx > 7 && hx < size - 7 && hy > 7 && hy < size - 7 ? (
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
        {bands.map(([u0, u1, c]) => {
          const [x0] = toScreen(s, u0);
          const [x1] = toScreen(s, u1);
          return <rect key={c + u0} x={x0} y={0} width={Math.max(0, x1 - x0)} height={size} fill={c} />;
        })}
        {statics.map((b, i) => {
          const [x0, y1] = toScreen(b.s0, b.u0);
          const [x1, y0] = toScreen(b.s1, b.u1);
          if (x1 < 0 || x0 > size || y1 < 0 || y0 > size) return null;
          return <rect key={i} x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={FILL[b.label]} rx={0.5} />;
        })}
        {routeEl}
        {homeEl}
        {targetEl}
        {wpEl}
        <g transform={`translate(${size / 2},${size / 2}) rotate(${(heading * 180) / Math.PI})`}>
          <path d="M0,-7 L5,5 L0,2.5 L-5,5 Z" fill="#ffffff" stroke="#0b1118" strokeWidth={1.2} />
        </g>
        <text x={size / 2} y={10} textAnchor="middle" fontSize={8} fill="rgba(255,255,255,0.75)" fontFamily="system-ui">
          ▲ street
        </text>
      </svg>
    </div>
  );
};

/** Human-readable place name for the player's position (HUD location line). */
export function locationName(x: number, z: number): string {
  const { s, u } = worldToStreet(x, z);
  if (s < -36.5) return 'Estate Link Road';
  if (isInside(MAMA_CHIDI, s, u)) return "Inside Mama Chidi's shop";
  if (isInside(RESTAURANT, s, u)) return "Inside Iya Bisi's Kitchen";
  if (isInside(STARTER_HOME, s, u)) return 'Inside your home';
  if (u < SECTION.fenceU - 0.3 && s > HOME_GATE.s0 - 4 && s < HOME_GATE.s1 + 7) return 'Your front yard';
  if (u < -5.6 && Math.abs(s - (HOME_GATE.s0 + HOME_GATE.s1) / 2) < 3) return 'By your home (No. 12)';
  if (u < -5.6) return Math.abs(s - -25.6) < 6 ? "By Mama Chidi's shop" : 'West sidewalk';
  if (u < -4.7) return 'Kerb & drain';
  if (u <= SECTION.road[1]) return 'Carriageway';
  if (u <= SECTION.sidewalkRight[1]) return 'East sidewalk';
  if (u < SECTION.commercialFrontU) return 'Parking apron';
  return 'Shop arcade';
}
