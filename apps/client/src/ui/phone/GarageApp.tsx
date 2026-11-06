import React from 'react';
import { districtById } from '@naija-life/shared';
import { useOwnedVehicles, vehicleOwnership } from '../../gameplay/vehicleOwnership';
import { useVehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { navigation } from '../../world/navigation';
import { waypoint } from '../../world/waypoint';
import { abujaNet, isConnectedArea, playerAbuja, toAbuja } from '../../world/link/networkStore';
import { playerEvents } from '../../engine/playerEvents';
import type { OwnedVehicle } from '../../gameplay/vehicleOwnershipCore';

/**
 * My Cars: the player's owned vehicles, where each is parked and whether it can be used; which car
 * "My Car" journeys use; and a walking route to a parked car (minimap and map), in either Abuja area.
 */
const btn: React.CSSProperties = { minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.16)', background: 'none', color: '#e5e7eb', cursor: 'pointer', fontWeight: 600 };

/** Walking route from the player to a parked car (the car's area may be the other one, by the Estate Link). */
function findCar(v: OwnedVehicle) {
  const pk = v.parked;
  if (!pk || !isConnectedArea(pk.districtId)) return;
  const [X, Z] = toAbuja(pk.districtId, pk.x, pk.z);
  waypoint.set({ districtId: pk.districtId, x: X, z: Z, label: v.name });
  const me = playerAbuja(), net = abujaNet.get();
  const r = me && net ? net.route(me[0], me[1], X, Z, 'walk') : null;
  if (r) navigation.set({ districtId: pk.districtId, mode: 'walk', label: v.name, points: [...r.points, [X, Z]], length: r.length, target: { x: X, z: Z } });
  playerEvents.emit({ type: 'notice', text: r ? `Route to your ${v.name} is on the minimap (${Math.round(r.length)} m).` : `Your ${v.name} is marked on the map.` });
}

export const GarageApp: React.FC<{ districtId: string; onOpenMap: () => void; onOpenDealer?: () => void }> = ({ districtId, onOpenMap, onOpenDealer }) => {
  const owned = useOwnedVehicles();
  const occ = useVehicleOccupancy();
  return (
    <div data-testid="garage-app">
      <h3 style={{ margin: '0 0 4px', fontSize: '1rem', color: '#fff' }}>🚗 My Cars</h3>
      {!owned.vehicles.length ? (
        <div style={{ padding: 14, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', marginTop: 10 }} data-testid="garage-empty">
          <div style={{ fontWeight: 700, color: '#fff' }}>You don't own a car yet</div>
          <div style={{ fontSize: '0.74rem', color: '#cbd5e1', marginTop: 4 }}>Cars you buy will appear here. Until then, get around by taxi or on foot.</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {onOpenDealer && <button type="button" onClick={onOpenDealer} style={{ ...btn, borderColor: 'rgba(0,214,125,0.5)', background: 'rgba(0,214,125,0.12)' }} data-testid="garage-open-dealer">🚘 Car dealership</button>}
            <button type="button" onClick={onOpenMap} style={btn}>🗺️ Open the map</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
          {owned.vehicles.map((v, i) => {
            const a = vehicleOwnership.availability(v, districtId);
            const inIt = occ?.instanceId === v.id;
            const where = v.parked ? (districtById(v.parked.districtId)?.displayName ?? v.parked.districtId) : null;
            return (
              <div key={v.id} data-testid={`garage-car-${v.id}`} style={{ padding: 10, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: `1px solid ${i === 0 ? 'rgba(0,214,125,0.5)' : 'rgba(255,255,255,0.08)'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ fontWeight: 700, color: '#fff' }}>{v.name}{v.plate ? ` · ${v.plate}` : ''}</div>
                  {i === 0 && <span style={{ fontSize: '0.62rem', color: '#00d67d', fontWeight: 800 }}>MY CAR</span>}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#cbd5e1' }}>{inIt ? 'You are in it' : where ? `Parked in ${where}` : 'Not delivered yet'}</div>
                <div style={{ fontSize: '0.72rem', color: a.ok || inIt ? '#86efac' : '#fbbf24' }} data-testid={`garage-status-${v.id}`}>
                  {inIt ? 'Driving' : a.ok ? 'Ready to drive: walk to it and tap Enter car' : a.reason === 'elsewhere' ? 'In the other area: it is a drive or walk away by the Estate Link' : a.message}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  {i > 0 && <button type="button" onClick={() => vehicleOwnership.setPreferred(v.id)} style={btn} data-testid={`garage-use-${v.id}`}>Use for journeys</button>}
                  {!inIt && v.parked && <button type="button" onClick={() => findCar(v)} style={btn} data-testid={`garage-find-${v.id}`}>📍 Find it</button>}
                </div>
              </div>
            );
          })}
          {onOpenDealer && <button type="button" onClick={onOpenDealer} style={{ ...btn, marginTop: 4 }}>🚘 Car dealership</button>}
        </div>
      )}
    </div>
  );
};
