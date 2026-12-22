import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { EstateStanding } from '../streetlife/StreetLifeScene';
import { prepareStreet } from '../streetlife/streetStore';
import { markShadowsDirty } from '../wuse2/geo/shadowDirty';
import type { GraphicsQuality } from '../../types';
import { ESTATE_DY, abujaToEstate } from './abujaLink';
import { ESTATE_TO_ABUJA, EstateStandsInWuse } from './estateFrame';
import { estateDistance } from './estatePad';

/**
 * Abuja Estate at its place in Wuse II (owner, 19 Dec 2026: the two are one city). It is drawn from NEAR metres away, long
 * before its entrance, prepared in the background a little per frame. Walking in changes only the coordinates (LinkWatcher).
 */
const NEAR = 260, FAR = 330;

export const EstateInWuse: React.FC<{ quality: GraphicsQuality; shadows: boolean; active: boolean; focusRef: React.MutableRefObject<THREE.Vector3> }> = ({ quality, shadows, active, focusRef }) => {
  const [near, setNear] = useState(false), [ready, setReady] = useState(false), was = useRef(false);
  /** The player in the estate's coordinates: its buildings choose their detail by it. */
  const focus = useRef(new THREE.Vector3(0, 0, 1e6));
  useFrame(() => {
    const p = focusRef.current, [x, z] = abujaToEstate(p.x, p.z);
    focus.current.set(x, p.y - ESTATE_DY, z);
    const next = estateDistance(p.x, p.z, FAR) < (was.current ? FAR : NEAR);
    if (next !== was.current) { was.current = next; setNear(next); }
  }, -1);
  useEffect(() => {
    if (!near || !active) return;
    let live = true;
    void prepareStreet(quality).then(() => { if (live) { setReady(true); markShadowsDirty(); } });
    return () => { live = false; };
  }, [near, active, quality]);
  if (!near || !ready) return null;
  return (
    <EstateStandsInWuse.Provider value>
      <group name="estate-in-wuse" matrixAutoUpdate={false} matrix={ESTATE_TO_ABUJA}>
        <React.Suspense fallback={null}><EstateStanding quality={quality} shadows={shadows} active={active} focusRef={focus} /></React.Suspense>
      </group>
    </EstateStandsInWuse.Provider>
  );
};
