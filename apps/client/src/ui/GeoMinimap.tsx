import React, { useState } from 'react';
import { GeoMap } from './GeoMap';
import { tapProps } from './touchTap';
import { useDistrictMap } from '../world/mapData';
import { useWaypoint } from '../world/waypoint';
import { useGuidance } from '../world/navigation';
import { useTaxi } from '../gameplay/localTransport';
import { taxiCar } from '../gameplay/taxiCar';
import { activeLocationId } from '../world/activeLocation';

const ZOOMS = [40, 80, 160]; // metres from centre to edge

/**
 * Circular minimap of a geographic district (north up), in the same frame and style as the Abuja
 * Estate minimap: roads and street names from OSM, the mapped-area edge, places, the Locations
 * marker. Tap it to open the Locations app; − / + zoom.
 */
export const GeoMinimap: React.FC<{ playerX: number; playerZ: number; rotationY: number; size?: number; onOpenMap?: () => void }> = ({ playerX, playerZ, rotationY, size = 104, onOpenMap }) => {
  const map = useDistrictMap();
  const wp = useWaypoint();
  const guide = useGuidance();
  const [zoom, setZoom] = useState(1);
  // the booked ride's car, tracked on its way and during the ride (re-read as the minimap updates)
  const ride = useTaxi();
  const t = taxiCar.get();
  const cars = ride && t?.world && t.location === activeLocationId() && ['requested', 'boarded', 'riding', 'arrived'].includes(ride.trip.phase) ? [{ x: t.world.x, z: t.world.z, yaw: t.world.yaw, label: 'Your ride' }] : [];
  // arrival and re-routing: world/link/NavigationWatcher.tsx (both areas)
  if (!map) return null;
  const zoomBtn = (label: string, aria: string, d: number, disabled: boolean) => (
    <button type="button" aria-label={aria} disabled={disabled} {...tapProps(() => setZoom((z) => Math.max(0, Math.min(ZOOMS.length - 1, z + d))))}
      style={{ width: 44, height: 44, padding: 0, border: 'none', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1 }}>
      <span style={{ width: 26, height: 26, borderRadius: '50%', background: 'rgba(9,13,18,0.82)', border: '1px solid rgba(0,214,125,0.55)', color: '#fff', fontWeight: 800, fontSize: 15, lineHeight: '24px', textAlign: 'center' }}>{label}</span>
    </button>
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }} data-testid="geo-minimap">
      <button
        type="button"
        disabled={!onOpenMap}
        aria-label={onOpenMap ? 'Minimap — open the map' : 'Minimap'}
        title={onOpenMap ? 'Open the map' : undefined}
        {...(onOpenMap ? tapProps(onOpenMap) : {})}
        style={{ display: 'block', padding: 0, width: size, height: size, borderRadius: '50%', overflow: 'hidden', border: '2px solid rgba(0, 214, 125, 0.55)', boxShadow: '0 4px 16px rgba(0, 0, 0, 0.6)', background: '#55604a', flexShrink: 0, cursor: onOpenMap ? 'pointer' : undefined }}
      >
        <GeoMap map={map} centre={[playerX, playerZ]} view={ZOOMS[zoom]} size={size} player={{ x: playerX, z: playerZ, rotationY }} waypoint={wp} guidance={guide} circular maxLabels={zoom === 0 ? 1 : 2} cars={cars} />
      </button>
      <div style={{ display: 'flex', gap: 4 }}>
        {zoomBtn('−', 'Zoom minimap out', 1, zoom === ZOOMS.length - 1)}
        {zoomBtn('+', 'Zoom minimap in', -1, zoom === 0)}
      </div>
    </div>
  );
};
