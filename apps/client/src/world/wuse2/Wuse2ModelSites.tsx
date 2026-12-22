import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BuildingModel } from '../buildings/EstateBuildings';
import { registerInteractable } from '../../gameplay/interactions';
import { physicsWorld } from '../../engine/physics/collision';
import { MARKET_COLLIDERS, MODEL_SITES, SITE_SERVICES, siteLabel, type ModelSite } from './modelSites';
import { siteGround } from './interiors/siteGround';
import { siteInterior } from './interiors/siteInterior';
import { SiteInterior, enterSite } from './interiors/SiteRoom';
import { vehicleOccupancy } from '../../gameplay/vehicleOccupancy';
import { properties } from '../../gameplay/propertyOwnership';
import { tileStore } from './tiles/tileStore';

/**
 * Wuse II's banks, hotels, clubs, Wuse Market and corner shops (modelSites.ts). Where a site has a model it stands on its
 * real OSM footprint while that footprint's section is loaded: the full copy within NEAR (not on Low), the light one out to FAR
 * (the market further: it is 170 m long). Every site has its door: "Enter" where it has a room (interiors/SiteRoom.tsx: its
 * service is offered inside, at the teller, the reception, the bar or the till), and a bank's ATM and the market's shops outside.
 */
const NEAR = 60, FAR = 260, MARKET_FAR = 520;

/** Where the door is offered: its planned spot if a player can stand there, else the nearest free spot out or along the front. */
const resolved = new Map<string, { at: [number, number]; t: number }>();
function doorAt(s: ModelSite): [number, number] {
  const now = performance.now(), hit = resolved.get(s.id);
  if (hit && now - hit.t < 2000) return hit.at; // colliders change only when the district or a section loads
  const c = s.model?.centre ?? s.footprint.reduce<[number, number]>((a, p) => [a[0] + p[0] / s.footprint.length, a[1] + p[1] / s.footprint.length], [0, 0]);
  const f = [s.door[0] - c[0], s.door[1] - c[1]], L = Math.hypot(f[0], f[1]) || 1, fx = f[0] / L, fz = f[1] / L;
  let at: [number, number] = s.door;
  search: for (let out = 0; out <= 8; out += 0.5) for (const side of [0, 1, -1, 2, -2, 3, -3]) {
    const x = s.door[0] + fx * out - fz * side, z = s.door[1] + fz * out + fx * side, y = physicsWorld.getGroundHeight(x, z);
    if (Number.isFinite(y) && physicsWorld.isSpaceFree(x, y, z, 0.4, 1.8)) { at = [x, z]; break search; }
  }
  resolved.set(s.id, { at, t: now });
  return at;
}

/** The market's solid blocks (build-market-el-naija.mjs: boxes in model metres) as colliders, while its section is loaded. */
function useMarketColliders(s: ModelSite, y: number | null) {
  useEffect(() => {
    if (s.kind !== 'market' || y == null || !s.model) return;
    const { centre, yaw, k } = s.model, c = Math.cos(yaw), n = Math.sin(yaw), prefix = `msite-${s.id}-`;
    const w = (x: number, z: number): [number, number] => [centre[0] + (x * c + z * n) * k, centre[1] + (-x * n + z * c) * k];
    let live = true;
    fetch(MARKET_COLLIDERS)
      .then((r) => (r.ok && /json/.test(r.headers.get('content-type') ?? '') ? r.json() : null))
      .then((d: { boxes: [number, number, number, number, number][] } | null) => {
        if (!live || !d) return;
        d.boxes.forEach(([x0, z0, x1, z1, top], i) => physicsWorld.addPolygon(`${prefix}${i}`, [w(x0, z0), w(x1, z0), w(x1, z1), w(x0, z1)], y - 0.3, y + top * k, 'Building'));
      })
      .catch(() => undefined);
    return () => { live = false; physicsWorld.removeById(prefix); };
  }, [s, y]);
}

function Site({ s, active, lowQuality, focusRef }: { s: ModelSite; active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }) {
  const version = useSyncExternalStore(tileStore.subscribe, tileStore.version);
  const [y, setY] = useState<number | null>(null);
  useEffect(() => setY(siteGround(s)), [s, version]);
  useMarketColliders(s, y);
  const band = useRef<0 | 1 | 2>(0);
  const [shown, setShown] = useState<0 | 1 | 2>(0);
  const far = s.kind === 'market' ? MARKET_FAR : FAR;
  // hidden while the player is in its room (the room is closed; parts of the model could reach into it)
  const inside = useSyncExternalStore(siteInterior.subscribe, siteInterior.get, siteInterior.get)?.siteId === s.id;
  useFrame(() => {
    const m = s.model; if (!m) return;
    const p = focusRef.current, d = Math.hypot(p.x - m.centre[0], p.z - m.centre[1]), b = band.current;
    let next: 0 | 1 | 2 = 0;
    if (active && y != null) {
      if (d < (b === 2 ? NEAR + 10 : NEAR)) next = 2;
      else if (d < (b >= 1 ? far + 20 : far)) next = 1;
    }
    if (next !== b) { band.current = next; setShown(next); }
  });
  if (!s.model || y == null) return null;
  return (
    <group name={`msite-${s.id}`} visible={!inside} position={[s.model.centre[0], y, s.model.centre[1]]} rotation={[0, s.model.yaw, 0]} scale={s.model.k}>
      <BuildingModel id={s.model.id} folder={s.model.folder} band={shown} lowQuality={lowQuality} />
    </group>
  );
}

const ICON: Record<ModelSite['kind'], string> = { bank: '🏦', hotel: '🏨', club: '🎶', market: '🛍️', shop: '🛒', property: '🏠' };
const VERB: Record<ModelSite['kind'], string> = { bank: 'ATM', hotel: 'Reception', club: 'Entrance', market: 'Shops', shop: 'Buy', property: 'For sale' };

export const Wuse2ModelSites: React.FC<{ active: boolean; lowQuality: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ active, lowQuality, focusRef }) => {
  useEffect(() => {
    const onFoot = () => !vehicleOccupancy.get().occupied && !siteInterior.get();
    // the service at the door: a bank's ATM and the market's shops (every other place offers its service inside)
    const offs = MODEL_SITES.filter((s) => SITE_SERVICES[s.kind].length && (!s.room || s.kind === 'bank')).map((s) =>
      registerInteractable({
        id: `msite_${s.id}`,
        label: () => `${siteLabel(s)}: ${VERB[s.kind]}`,
        icon: ICON[s.kind],
        s: 0, u: 0, radius: 2.6, priority: 5, location: 'wuse-2', at: () => doorAt(s), available: onFoot,
        run: () => ({ open: { kind: 'service', placeId: s.id } }),
      })
    );
    // property for sale: only its owner goes in; anyone else is shown the listing in the Estate app
    const mayEnter = (s: ModelSite) => s.kind !== 'property' || properties.owns(s.id);
    for (const s of MODEL_SITES.filter((q) => q.kind === 'property' && q.property)) offs.push(registerInteractable({
      id: `msite_sale_${s.id}`,
      label: () => `For sale: ${siteLabel(s)} · ₦${s.property!.price.toLocaleString()}`,
      icon: '🏷️',
      s: 0, u: 0, radius: 2.6, priority: 6, location: 'wuse-2', at: () => doorAt(s), available: () => onFoot() && !properties.owns(s.id),
      run: () => ({ open: { kind: 'estate', listingId: s.id } }),
    }));
    for (const s of MODEL_SITES.filter((q) => q.room)) offs.push(registerInteractable({
      id: `msite_enter_${s.id}`,
      label: () => (s.kind === 'property' ? `Enter your ${siteLabel(s)}` : `Enter ${siteLabel(s)}`),
      icon: '🚪',
      s: 0, u: 0, radius: 2.6, priority: 6, location: 'wuse-2', at: () => doorAt(s), available: () => onFoot() && mayEnter(s),
      run: () => (enterSite(s, doorAt(s)) ? {} : { toast: { ok: false, text: 'This place is closed.' } }),
    }));
    ((import.meta.env?.DEV ? window : {}) as unknown as { __modelSites?: unknown }).__modelSites = { sites: MODEL_SITES, doorAt };
    return () => { offs.forEach((o) => o()); siteInterior.leave(); };
  }, []);
  return (
    <group name="wuse2-model-sites">
      {MODEL_SITES.filter((s) => s.model).map((s) => <Site key={s.id} s={s} active={active} lowQuality={lowQuality} focusRef={focusRef} />)}
      <SiteInterior />
    </group>
  );
};
