import React, { useState } from 'react';
import { DISTRICTS, districtById, worldToGeo, type DistrictDef } from '@naija-life/shared';
import { GeoMap } from '../GeoMap';
import { Minimap, locationName } from '../Minimap';
import { nearestRoad, useDistrictMap } from '../../world/mapData';
import { useWaypoint, waypoint } from '../../world/waypoint';

export interface PhoneLocation { districtId: string; x: number; z: number; rotationY: number }

const ZOOMS = [80, 160, 320];
const card: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 10, marginBottom: 12 };
const h: React.CSSProperties = { fontSize: '0.7rem', color: '#00d67d', fontWeight: 800, letterSpacing: '0.06em', margin: '0 0 6px' };
const small: React.CSSProperties = { fontSize: '0.68rem', color: '#94a3b8' };
const btn: React.CSSProperties = { minHeight: 44, minWidth: 44, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(0,214,125,0.5)', background: 'rgba(0,214,125,0.12)', color: '#e5e7eb', fontWeight: 700, fontSize: '0.74rem', cursor: 'pointer' };

/**
 * Locations (Maps) app: where you are, the map, destinations in this district, and the Abuja
 * districts. Reads the same map data and waypoint as the minimap (world/mapData, world/waypoint)
 * and the district registry: no separate state. Moving between Abuja districts is free; interstate
 * travel is the separate Travel app.
 */
export const LocationsApp: React.FC<{ here: PhoneLocation; onGoTo: (districtId: string) => void; onOpenMap: (query?: string) => void }> = ({ here, onGoTo, onOpenMap }) => {
  const [q, setQ] = useState('');
  const map = useDistrictMap();
  const wp = useWaypoint();
  const [zoom, setZoom] = useState(1);
  const [note, setNote] = useState<string | null>(null);
  const district = districtById(here.districtId);
  const geo = map && map.districtId === here.districtId ? map : null;
  const road = geo ? nearestRoad(geo, here.x, here.z)?.road.name ?? null : null;
  const ll = geo ? worldToGeo(here.x, here.z) : null;
  const dist = (x: number, z: number) => Math.round(Math.hypot(x - here.x, z - here.z));

  const status = (d: DistrictDef) =>
    d.id === here.districtId ? { text: 'You are here', colour: '#00d67d' } : d.status === 'playable' ? { text: 'Available', colour: '#86efac' } : { text: 'Coming soon', colour: '#94a3b8' };
  const abuja = DISTRICTS.filter((d) => d.world === 'abuja-geo');
  const estate = DISTRICTS.find((d) => d.id === 'abuja-estate')!;

  return (
    <div data-testid="locations-app">
      <h3 style={{ margin: '0 0 10px', fontSize: '1rem', color: '#fff' }}>📍 Locations</h3>
      <form onSubmit={(e) => { e.preventDefault(); onOpenMap(q); }} style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search places" aria-label="Search places on the map" style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 10, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.05)', color: '#fff', padding: '0 10px' }} />
        <button type="submit" style={btn} data-testid="locations-open-map">🗺️ Map</button>
      </form>

      <div style={card} data-testid="locations-current">
        <p style={h}>CURRENT LOCATION</p>
        <div style={{ fontWeight: 800, color: '#fff' }}>{district?.displayName ?? here.districtId}</div>
        {geo ? (
          <>
            <div style={{ fontSize: '0.78rem', color: '#e5e7eb' }}>{road ?? 'Off-road'}{road ? ' (OpenStreetMap name)' : ''}</div>
            {ll && <div style={small}>{ll.lat.toFixed(5)}° N, {ll.lon.toFixed(5)}° E</div>}
            <div style={small}>Part of Wuse II is open to explore so far.</div>
          </>
        ) : (
          <>
            <div style={{ fontSize: '0.78rem', color: '#e5e7eb' }}>{locationName(here.x, here.z)}</div>
            <div style={small}>A fictional neighbourhood made for the game, so it isn't on the real map.</div>
          </>
        )}
      </div>

      <div style={card}>
        <p style={h}>MAP</p>
        {geo ? (
          <>
            <div style={{ borderRadius: 10, overflow: 'hidden', width: 'fit-content', margin: '0 auto' }} data-testid="locations-map">
              <GeoMap map={geo} centre={[here.x, here.z]} view={ZOOMS[zoom]} size={252} player={here} waypoint={wp} maxLabels={6} showExits
                onPick={(x, z) => {
                  const b = geo.bounds;
                  if (x < b.min[0] || x > b.max[0] || z < b.min[1] || z > b.max[1]) { setNote('That point is outside the mapped area.'); return; }
                  waypoint.set({ districtId: geo.districtId, x, z, label: 'Dropped pin' });
                  setNote(`Marker set, ${dist(x, z)} m away.`);
                }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
              <button type="button" style={btn} aria-label="Zoom map out" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}>−</button>
              <span style={small}>Tap the map to drop a marker · dashed line: area open to explore</span>
              <button type="button" style={btn} aria-label="Zoom map in" disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))}>+</button>
            </div>
            <div style={{ ...small, marginTop: 4 }}>{geo.source}</div>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <Minimap playerX={here.x} playerZ={here.z} rotationY={here.rotationY} size={220} />
            <div style={small}>Street-aligned map of the estate (ahead = up).</div>
          </div>
        )}
        {wp && wp.districtId === here.districtId && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, gap: 8 }} data-testid="locations-marker">
            <span style={{ fontSize: '0.74rem', color: '#fca5a5' }}>📌 {wp.label} · {dist(wp.x, wp.z)} m</span>
            <button type="button" style={btn} onClick={() => { waypoint.set(null); setNote('Marker cleared.'); }}>Clear</button>
          </div>
        )}
        {note && <div role="status" style={{ ...small, color: '#86efac', marginTop: 4 }}>{note}</div>}
      </div>

      {geo && (
        <div style={card}>
          <p style={h}>DESTINATIONS IN {district?.displayName.toUpperCase()}</p>
          {geo.markers.map((m) => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '4px 0' }}>
              <div>
                <div style={{ fontSize: '0.8rem', color: '#fff' }}>{m.icon} {m.label}</div>
                <div style={small}>{m.note} · {dist(m.x, m.z)} m</div>
              </div>
              <button type="button" style={btn} data-testid={`mark-${m.id}`} onClick={() => { waypoint.set({ districtId: geo.districtId, x: m.x, z: m.z, label: m.label }); setNote(`Marker set: ${m.label}. Follow the red pin on the minimap.`); }}>
                Mark
              </button>
            </div>
          ))}
          <div style={{ ...small, marginTop: 4 }}>More places are being added to the map.</div>
        </div>
      )}

      <div style={card} data-testid="locations-districts">
        <p style={h}>ABUJA DISTRICTS</p>
        <div style={{ ...small, marginBottom: 6 }}>Moving between Abuja districts is free. More districts open as the city grows.</div>
        {[estate, ...abuja].map((d) => {
          const s = status(d);
          const canGo = d.status === 'playable' && d.id !== here.districtId;
          return (
            <div key={d.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '3px 0', minHeight: 30 }}>
              <div>
                <div style={{ fontSize: '0.8rem', color: d.status === 'playable' ? '#fff' : '#94a3b8' }}>{d.displayName}</div>
                <div style={{ fontSize: '0.64rem', color: s.colour }}>{s.text}{d.id === 'abuja-estate' ? ' · fictional' : d.coverage.kind === 'sample' ? ' · partly open' : ''}</div>
              </div>
              {canGo && (districtById(here.districtId)?.connectedTo.includes(d.id)
                ? <button type="button" style={btn} data-testid={`goto-${d.id}`} onClick={() => onOpenMap(d.id === 'abuja-estate' ? "Mama Chidi" : 'Wuse II')}>Directions</button>
                : <button type="button" style={btn} data-testid={`goto-${d.id}`} onClick={() => onGoTo(d.id)}>Go</button>)}
            </div>
          );
        })}
      </div>

      <div style={{ ...card, opacity: 0.75 }}>
        <p style={h}>LOCAL TRANSPORT</p>
        <div style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>🚕 Taxi · 🚌 Bus · 🛺 Keke</div>
        <div style={small}>Taxis: book from the map. Buses and keke are coming soon. For other states, use Travel.</div>
      </div>
    </div>
  );
};
