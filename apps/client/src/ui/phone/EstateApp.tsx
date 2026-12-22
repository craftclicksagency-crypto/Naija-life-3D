import React, { Suspense, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { useEconomy } from '../../gameplay/demoEconomy';
import { estateFocus, properties, propertyListings, useProperties } from '../../gameplay/propertyOwnership';
import type { ModelSite } from '../../world/wuse2/modelSites';
import { isFlat, roomKindOf } from '../../world/wuse2/interiors/roomLayout';
import { waypoint } from '../../world/waypoint';
import type { PhoneLocation } from './LocationsApp';

/**
 * Estate (phone): property for sale in Wuse II. Each listing is one of the owner's buildings standing on a real
 * OpenStreetMap plot (world/wuse2/modelSites.ts, kind 'property'); the listings and their prices are the game's own
 * (game values, not market prices), the address is the nearest named road. Bought once with the wallet
 * (gameplay/propertyOwnership.ts: one charge per listing, saved with the game); the owner can then go in at its door.
 */
const naira = (n: number) => `₦${n.toLocaleString()}`;
const USE: Record<string, string> = { home: 'Home', shop: 'Shop', office: 'Offices', health: 'Clinic / hospital' };
const FILTERS = ['All', 'Homes', 'Business', 'Affordable', 'Mine'] as const;

const area = (fp: [number, number][]) => Math.abs(fp.reduce((a, [x, z], i) => { const [x2, z2] = fp[(i + 1) % fp.length]; return a + x * z2 - x2 * z; }, 0)) / 2;
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** World x east, z south (NL-WUSE2-TM grid, z = -north). */
function bearing(from: { x: number; z: number }, to: [number, number]) {
  const dx = to[0] - from.x, dn = -(to[1] - from.z), d = Math.hypot(dx, dn);
  const deg = (Math.atan2(dx, dn) * 180) / Math.PI;
  return { d, dir: COMPASS[(Math.round(((deg + 360) % 360) / 45)) % 8] };
}
const distText = (d: number) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);

const Turntable: React.FC<{ url: string; onReady: () => void }> = ({ url, onReady }) => {
  const { scene } = useGLTF(url);
  const obj = useMemo(() => {
    const c = scene.clone(true), b = new THREE.Box3().setFromObject(c), size = b.getSize(new THREE.Vector3()), k = 2 / Math.max(size.x, size.y, size.z);
    const g = new THREE.Group(); c.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g.add(c); g.scale.setScalar(k);
    return g;
  }, [scene]);
  const g = useRef<THREE.Group>(null);
  React.useEffect(onReady, [onReady]);
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.4; });
  return <group ref={g}><primitive object={obj} /></group>;
};

const Preview: React.FC<{ s: ModelSite }> = ({ s }) => {
  const [ready, setReady] = useState(false);
  const onReady = React.useCallback(() => setReady(true), []);
  const m = s.model!;
  return (
    <div style={{ position: 'relative', height: 170, borderRadius: 12, overflow: 'hidden', background: 'radial-gradient(circle at 50% 40%, #2f4436, #0b1310)' }} data-testid="estate-preview" data-ready={ready ? 'model' : 'loading'}>
      {!ready && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#94a3b8', fontSize: '0.72rem' }}>Loading the building…</div>}
      <Canvas dpr={1} camera={{ position: [2.4, 1.7, 2.4], fov: 35 }} onCreated={({ camera }) => camera.lookAt(0, 0.6, 0)}>
        <hemisphereLight args={['#ffffff', '#6b5d4a', 1.1]} />
        <directionalLight position={[4, 6, 3]} intensity={1.6} />
        <Suspense fallback={null}>
          <Turntable url={`/models/${m.folder}/${m.id}.glb`} onReady={onReady} />
        </Suspense>
      </Canvas>
    </div>
  );
};

export const EstateApp: React.FC<{ here: PhoneLocation; onOpenMap?: () => void }> = ({ here, onOpenMap }) => {
  const econ = useEconomy();
  const mine = useProperties();
  const all = useMemo(() => propertyListings().slice().sort((a, b) => a.property!.price - b.property!.price), []);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All');
  const [sel, setSel] = useState<string | null>(() => estateFocus.take());
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const inWuse = here.districtId === 'wuse-2';
  const owns = (id: string) => mine.owned.some((p) => p.id === id);
  const shown = all.filter((s) => {
    const p = s.property!;
    if (filter === 'Homes') return p.use === 'home';
    if (filter === 'Business') return p.use !== 'home';
    if (filter === 'Affordable') return p.price <= econ.balance && !owns(s.id);
    if (filter === 'Mine') return owns(s.id);
    return true;
  });
  const site = all.find((s) => s.id === sel) ?? null;
  const top = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => { top.current?.scrollIntoView({ block: 'start' }); }, [sel]);

  if (!site) {
    return (
      <div data-testid="estate-app" ref={top}>
        <h3 style={{ margin: '0 0 2px', fontSize: '1rem', color: '#fff' }}>🏡 Estate · Wuse II</h3>
        <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginBottom: 10 }}>Your balance: {naira(econ.balance)} · you own {mine.owned.length} of {all.length}</div>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6, touchAction: 'pan-x' }}>
          {FILTERS.map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}
              style={{ minHeight: 44, borderRadius: 22, padding: '0 14px', border: 0, whiteSpace: 'nowrap', fontWeight: 700, background: filter === f ? '#52ebb0' : '#1b252e', color: filter === f ? '#06281e' : 'white' }}>{f}</button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!shown.length && <p style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>{filter === 'Mine' ? 'You do not own any property yet.' : 'Nothing here yet: keep earning.'}</p>}
          {shown.map((s) => {
            const p = s.property!, own = owns(s.id), b = inWuse ? bearing(here, s.door) : null;
            return (
              <button key={s.id} type="button" data-testid={`estate-listing-${s.id}`} onClick={() => { setSel(s.id); setConfirm(false); setResult(null); }}
                style={{ textAlign: 'left', padding: 10, minHeight: 56, borderRadius: 12, background: own ? 'rgba(0,214,125,0.1)' : 'rgba(255,255,255,0.04)', border: `1px solid ${own ? 'rgba(0,214,125,0.5)' : 'rgba(255,255,255,0.1)'}`, color: '#fff', cursor: 'pointer', display: 'grid', gap: 3 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontWeight: 700 }}>{p.label}</span>
                  <span style={{ fontWeight: 800, color: own ? '#86efac' : econ.balance >= p.price ? '#86efac' : '#fbbf24' }}>{own ? 'Yours' : naira(p.price)}</span>
                </span>
                <span style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>{USE[p.use]} · {p.street ?? 'Wuse II'} · plot {Math.round(area(s.footprint))} m²{b ? ` · ${distText(b.d)} ${b.dir}` : ''}</span>
              </button>
            );
          })}
        </div>
        <p style={{ fontSize: '0.6rem', color: '#64748b', marginTop: 10 }}>Listings and prices are the game&apos;s own. The plots are real Wuse II buildings from OpenStreetMap (© OpenStreetMap contributors, ODbL).</p>
      </div>
    );
  }

  const p = site.property!, own = owns(site.id), deed = mine.owned.find((x) => x.id === site.id), b = inWuse ? bearing(here, site.door) : null;
  const canAfford = econ.balance >= p.price;
  const mark = () => { waypoint.set({ districtId: 'wuse-2', x: site.door[0], z: site.door[1], label: p.label }); onOpenMap?.(); };
  return (
    <div data-testid="estate-detail" ref={top}>
      <button type="button" onClick={() => setSel(null)} style={{ minHeight: 44, padding: '0 10px', background: 'none', border: 'none', color: '#93c5fd', cursor: 'pointer' }}>← All property</button>
      <h3 style={{ margin: '2px 0 6px', fontSize: '1rem', color: '#fff' }}>{p.label}</h3>
      <Preview key={site.id} s={site} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: '4px 10px', fontSize: '0.74rem', color: '#e2e8f0', margin: '10px 0' }} data-testid="estate-specs">
        <span style={{ color: '#94a3b8' }}>Use</span><span>{USE[p.use]}</span>
        <span style={{ color: '#94a3b8' }}>Address</span><span>{p.street ? `${p.street}, Wuse II` : 'Wuse II'}</span>
        <span style={{ color: '#94a3b8' }}>Plot</span><span>{Math.round(area(site.footprint))} m²</span>
        {site.room && <><span style={{ color: '#94a3b8' }}>Inside</span><span>{isFlat(roomKindOf(site), site.room.w, site.room.d) ? '2 bedrooms and a parlour, ' : ''}{Math.round(site.room.w)} × {Math.round(site.room.d)} m, furnished</span></>}
        {b && <><span style={{ color: '#94a3b8' }}>From you</span><span>{distText(b.d)} {b.dir}</span></>}
        <span style={{ color: '#94a3b8' }}>Price</span><span style={{ fontWeight: 800 }}>{naira(p.price)}</span>
      </div>
      <button type="button" className="btn-secondary" style={{ width: '100%', minHeight: 44, marginBottom: 8 }} onClick={mark} data-testid="estate-mark">📍 Mark it on the map</button>
      {own ? (
        <div data-testid="estate-owned" style={{ padding: 10, borderRadius: 10, background: 'rgba(0,214,125,0.12)', border: '1px solid #00d67d', fontSize: '0.76rem', color: '#e2e8f0' }}>
          {result?.ok ? result.message : `Yours since ${new Date(deed!.boughtAt).toLocaleDateString()}. Walk to its door to go in.`}
        </div>
      ) : result ? (
        <div data-testid="estate-result" style={{ padding: 10, borderRadius: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.6)', fontSize: '0.76rem', color: '#e2e8f0' }}>{result.message}</div>
      ) : confirm ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: '0.76rem', color: '#fde68a' }}>Buy the {p.label} for {naira(p.price)}? It will be yours, and only you can go in.</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-primary" style={{ flex: 1, minHeight: 44 }} data-testid="estate-confirm"
              onClick={() => { const r = properties.buy(site.id); setResult({ ok: r.ok, message: r.message }); }}>Confirm · pay {naira(p.price)}</button>
            <button type="button" className="btn-secondary" style={{ minHeight: 44, padding: '0 14px' }} onClick={() => setConfirm(false)}>Back</button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn-primary" style={{ width: '100%', minHeight: 44 }} disabled={!canAfford} onClick={() => setConfirm(true)} data-testid="estate-buy">
          {canAfford ? `Buy for ${naira(p.price)}` : `You need ${naira(p.price - econ.balance)} more`}
        </button>
      )}
    </div>
  );
};
