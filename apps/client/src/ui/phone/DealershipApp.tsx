import React, { Suspense, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useEconomy } from '../../gameplay/demoEconomy';
import { dealership, newPurchaseId } from '../../gameplay/dealership';
import { useOwnedVehicles } from '../../gameplay/vehicleOwnership';
import { fleetCars, fleetManifestOf } from '../../world/vehicles/fleet';
import type { VehicleModelSpec } from '../../world/vehicles/vehicleAdapter';

/**
 * Car dealership (phone): browse the approved collection, preview a car in 3D (only the selected car's
 * model is loaded), read its specifications, and buy it with in-game money. Prices are game-economy
 * values (gameplay/vehicleEconomy.ts), not real-world market prices; handling figures are game tuning.
 * A purchase is confirmed once (one purchase id per confirmation: no double charge) and the car is
 * delivered by the road nearby.
 */
const naira = (n: number) => `₦${n.toLocaleString()}`;
const CLASS: Record<string, string> = { saloon: 'Saloon', coupe: 'Coupé', hatchback: 'Hatchback', suv: 'SUV', van: 'Van', minibus: 'Bus', motorcycle: 'Motorcycle' };

const Turntable: React.FC<{ url: string; onReady: () => void }> = ({ url, onReady }) => {
  const { scene } = useGLTF(url);
  const obj = useMemo(() => scene.clone(true), [scene]);
  const g = useRef<THREE.Group>(null);
  React.useEffect(onReady, [onReady]);
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.5; });
  return <group ref={g}><primitive object={obj} /></group>;
};

/** The 3D turntable; until its model has loaded, the car's still picture stands in (never an empty box). */
const Preview: React.FC<{ spec: VehicleModelSpec }> = ({ spec }) => {
  const [ready, setReady] = useState(false);
  const onReady = React.useCallback(() => setReady(true), []);
  return (
  <div style={{ position: 'relative', height: 170, borderRadius: 12, overflow: 'hidden', background: 'radial-gradient(circle at 50% 40%, #2b3b4d, #0b1118)' }} data-testid="dealer-preview" data-ready={ready ? 'model' : 'picture'}>
    {!ready && <img alt="" src={'/models/vehicles/previews/' + spec.typeId + '.webp'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />}
    <Canvas dpr={1} camera={{ position: [spec.size.length * 1.17, spec.size.height * 1.18, spec.size.length * 1.17], fov: 35 }} onCreated={({ camera }) => camera.lookAt(0, spec.size.height * 0.5, 0)}>
      <hemisphereLight args={['#ffffff', '#6b5d4a', 1.1]} />
      <directionalLight position={[4, 6, 3]} intensity={1.6} />
      <Suspense fallback={null}>
        {/* the mid-detail model: exterior, light enough for a phone preview */}
        <Turntable url={spec.files.mid ?? spec.files.far ?? spec.files.near} onReady={onReady} />
      </Suspense>
    </Canvas>
  </div>
  );
};

export const DealershipApp: React.FC<{ onDone?: () => void }> = ({ onDone }) => {
  const econ = useEconomy();
  const owned = useOwnedVehicles();
  const cars = fleetCars().filter((c) => c.roles.includes('owned') && dealership.price(c.typeId) != null);
  const [category, setCategory] = useState('All');
  const visible = cars.filter(c => {
    if (category === 'All') return true;
    if (category === 'Affordable') return dealership.price(c.typeId)! <= econ.balance;
    return (CLASS[c.vehicleClass] ?? c.vehicleClass) === category;
  });
  const [sel, setSel] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null); // purchase id, fixed when the player confirms
  const [result, setResult] = useState<{ ok: boolean; message: string; plate?: string | null } | null>(null);
  const spec = cars.find((c) => c.typeId === sel) ?? null;

  const detail = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    detail.current?.scrollIntoView({ block: 'start' });
  }, [sel]);

  if (!spec) {
    return (
      <div data-testid="dealer-app" ref={detail}>
        <h3 style={{ margin: '0 0 2px', fontSize: '1rem', color: '#fff' }}>🚘 Vehicle collection</h3>
        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 10 }}>Your balance: {naira(econ.balance)}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{display:'flex',gap:6,overflowX:'auto',paddingBottom:4,touchAction:'pan-x'}}>
            {['All','Affordable',...new Set(cars.map(c => CLASS[c.vehicleClass] ?? c.vehicleClass))].map(label =>
              <button key={label} aria-pressed={category === label} onClick={() => setCategory(label)}
                style={{minHeight:44,borderRadius:22,padding:'0 14px',border:0,whiteSpace:'nowrap',fontWeight:700,
                  background:category === label ? '#52ebb0' : '#1b252e',color:category === label ? '#06281e' : 'white'}}>
                {label}{label === 'All' ? ' ('+cars.length+')' : ''}
              </button>)}
          </div>
          {!visible.length && <p>Keep earning to afford your first vehicle.</p>}
          {visible.map((c) => {
            const price = dealership.price(c.typeId)!;
            const n = owned.vehicles.filter((v) => v.typeId === c.typeId).length;
            return (
              <button key={c.typeId} type="button" onClick={() => { setSel(c.typeId); setResult(null); setConfirm(null); }} data-testid={`dealer-car-${c.typeId}`}
                style={{ textAlign: 'left', padding: 10, minHeight: 56, borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', cursor: 'pointer' }}>
                <img alt="" loading="lazy" src={'/models/vehicles/previews/'+c.typeId+'.webp'}
                  style={{float:'left',width:'32%',height:64,objectFit:'contain',marginRight:10,background:'radial-gradient(#445466,#18232d)',borderRadius:10}} />
                <div style={{ display: 'grid', gap: 3 }}>
                  <span style={{ fontWeight: 700 }}>{c.name}</span>
                  <span style={{ fontWeight: 800, color: econ.balance >= price ? '#86efac' : '#fbbf24' }}>{naira(price)}</span>
                </div>
                <div style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>{CLASS[c.vehicleClass] ?? c.vehicleClass} · {c.capacity} {c.capacity === 1 ? 'seat' : 'seats'}{n ? ` · you own ${n}` : ''}</div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const price = dealership.price(spec.typeId)!;
  const m = fleetManifestOf(spec.typeId);
  const canAfford = econ.balance >= price;
  return (
    <div data-testid="dealer-detail" ref={detail}>
      <button type="button" onClick={() => setSel(null)} style={{ minHeight: 44, padding: '0 10px', background: 'none', border: 'none', color: '#93c5fd', cursor: 'pointer' }}>← All vehicles</button>
      <h3 style={{ margin: '2px 0 6px', fontSize: '1rem', color: '#fff' }}>{spec.name}</h3>
      <Preview key={spec.typeId} spec={spec} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 10px', fontSize: '0.74rem', color: '#e2e8f0', margin: '10px 0' }} data-testid="dealer-specs">
        <span style={{ color: '#94a3b8' }}>Body</span><span>{CLASS[spec.vehicleClass] ?? spec.vehicleClass}{spec.vehicleClass !== 'motorcycle' && (spec.seats[0].local[0] >= 0 ? ', left-hand drive' : ', right-hand drive')}</span>
        <span style={{ color: '#94a3b8' }}>Seats</span><span>{spec.capacity}</span>
        <span style={{ color: '#94a3b8' }}>Length × width</span><span>{spec.size.length.toFixed(2)} × {spec.size.width.toFixed(2)} m</span>
        <span style={{ color: '#94a3b8' }}>Wheelbase</span><span>{spec.wheelBase.toFixed(2)} m</span>
        <span style={{ color: '#94a3b8' }}>Top speed in town</span><span>{Math.round(spec.driving.maxSpeed * 3.6)} km/h (game setting)</span>
        <span style={{ color: '#94a3b8' }}>Price</span><span style={{ fontWeight: 800 }}>{naira(price)}</span>
      </div>
      <div style={{ fontSize: '0.62rem', color: '#64748b', marginBottom: 8 }}>3D model: {m?.title ?? spec.name} by {spec.licence.author.replace(/\s*\(.*\)$/, '')} ({spec.licence.id})</div>
      {result ? (
        <div data-testid="dealer-result" style={{ padding: 10, borderRadius: 10, background: result.ok ? 'rgba(0,214,125,0.12)' : 'rgba(239,68,68,0.12)', border: `1px solid ${result.ok ? '#00d67d' : 'rgba(239,68,68,0.6)'}`, fontSize: '0.76rem', color: '#e2e8f0' }}>
          {result.message}{result.plate ? ` Plate: ${result.plate}.` : ''}
          {result.ok && onDone && <button type="button" className="btn-secondary" style={{ minHeight: 44, marginTop: 8, width: '100%' }} onClick={onDone} data-testid="dealer-goto-garage">See it in My Cars</button>}
        </div>
      ) : confirm ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: '0.76rem', color: '#fde68a' }}>Buy the {spec.name} for {naira(price)}? It will be parked by the road near you.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} data-testid="dealer-confirm"
              onClick={() => { const r = dealership.buy(spec.typeId, confirm); setResult(r.ok ? { ok: true, message: r.message, plate: r.vehicle.plate } : { ok: false, message: r.message }); }}>Confirm · pay {naira(price)}</button>
            <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 14px' }} onClick={() => setConfirm(null)}>Back</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-primary" style={{ width: '100%', minHeight: 44 }} disabled={!canAfford} onClick={() => setConfirm(newPurchaseId())} data-testid="dealer-buy">
          {canAfford ? `Buy for ${naira(price)}` : `You need ${naira(price - econ.balance)} more`}
        </button>
      )}
    </div>
  );
};
