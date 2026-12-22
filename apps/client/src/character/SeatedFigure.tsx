import { FaceShape, GarmentLayer } from './CharacterAppearance';
import { styleResident } from './residentStyle';
import React, { Component, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHARACTER_ASSETS, POLITICIAN_URL, type CharacterAssetId, findMatchingClipName } from './config/characterAssets';
import { cloneCharacterRig, getPreparedClips } from './GltfCharacter';
import { seatedRig, type SeatRole, type SeatTargets } from './animation/seatedPose';
import { useEconomy } from '../gameplay/demoEconomy';
import { prepareAuthoredOutfitMaterials, syncCharacterAccessories, updateAuthoredOutfitMaterials } from './characterStyle';

/**
 * A character sitting in a car seat: the citizen rig (the game's only character model) in a seated pose
 * (animation/seatedPose.ts), in the car's local frame (a child of the drawn car, so it moves with it exactly).
 * The hips sit on the seat; the feet rest on the floor in front of it; a driver's hands hold the measured
 * steering-wheel rim at ten to two and follow it as it turns; the body is lowered if the head would touch the
 * roof. Used for the ride-hailing driver, traffic drivers, and the player while seated (third-person view).
 */
/** Metres right (+X), up and forward from the seat, then the share of the character's own size. */
export type SeatFit = readonly [number, number, number, number];
export interface SeatGeometry {
  motorcycle?: boolean;
  /** Seat position (car-local metres: nose +Z, left +X, tyres on y = 0). */
  seat: [number, number, number];
  /** Inside height under the roof (the car's height). */
  roof: number;
  /** Floor height in the footwell. */
  floor: number;
  /** The measured steering wheel (driver), if the model has one. */
  wheel?: { centre: [number, number, number]; axis: [number, number, number]; radius: number } | null;
  /** Moves the figure [x, y, z] on the seat and sizes it, where the cabin is tighter than the seat suggests (world/vehicles/seatFits.ts). */
  fit?: SeatFit;
  /** A motorcycle's measured handlebar grips and footpegs, +X side first (vehicleRigs.ts, VR02). */
  grips?: [[number, number, number], [number, number, number]];
  pegs?: [[number, number, number], [number, number, number]];
}
export interface SeatedFigureProps extends SeatGeometry {
  role: SeatRole;
  /** Steering-wheel angle (radians, positive turning right), read every frame (driver). */
  wheelAngle?: () => number;
  /** 0..1, read every frame (boarding fades); omitted: always 1. */
  opacity?: () => number;
  name: string;
  /** Explicit rig asset: `politician_agbada` for player, `citizen_male` strictly for NPC drivers. */
  assetId?: CharacterAssetId;
}

const NO_FIT: SeatFit = [0, 0, 0, 1];
const HIP_ABOVE_SEAT = 0.06;
const HEAD_CLEAR = 0.1; // metres kept between the top of the head and the outside of the roof
const MAX_WHEEL = 1.0; // radians: past this a driver shuffles their hands; the pose holds there

/** The hands' grip points on the rim for a wheel angle (car-local). */
export function gripPoints(w: NonNullable<SeatGeometry['wheel']>, angle: number, out: { leftHand: THREE.Vector3; rightHand: THREE.Vector3 }) {
  const C = new THREE.Vector3(...w.centre);
  let A = new THREE.Vector3(...w.axis).normalize();
  if (A.z > 0) A = A.negate(); // toward the driver
  const up = new THREE.Vector3(0, 1, 0).addScaledVector(A, -A.y).normalize();
  const left = new THREE.Vector3(1, 0, 0).addScaledVector(A, -A.x).addScaledVector(up, -up.x).normalize();
  const k = Math.max(-MAX_WHEEL, Math.min(MAX_WHEEL, angle));
  const at = (theta: number, o: THREE.Vector3) => o.copy(C).addScaledVector(up, Math.cos(theta) * w.radius).addScaledVector(left, Math.sin(theta) * w.radius).addScaledVector(A, 0.03);
  // ten to two; turning right (clockwise as the driver sees it) carries both hands round to the right
  at(Math.PI / 3 - k, out.leftHand);
  at(-Math.PI / 3 - k, out.rightHand);
  return out;
}

class SeatedFigureErrorBoundary extends Component<
  { name: string; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { name: string; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.warn(`[SeatedFigure] Failed to load seated rig "${this.props.name}": ${error.message}`);
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export const SeatedFigure: React.FC<SeatedFigureProps> = (props) => (
  <SeatedFigureErrorBoundary name={props.name}>
    <Suspense fallback={null}>
      <SeatedFigureInner {...props} />
    </Suspense>
  </SeatedFigureErrorBoundary>
);

const SeatedFigureInner: React.FC<SeatedFigureProps> = ({ seat: rigSeat, fit = NO_FIT, roof, floor, wheel, motorcycle, grips, pegs, role, wheelAngle, opacity, name, assetId }) => {
  const isPlayer = name.startsWith('player-');
  const resolvedAssetId: CharacterAssetId = assetId ?? (isPlayer ? 'politician_agbada' : 'citizen_male');
  const config = CHARACTER_ASSETS[resolvedAssetId];
  const helmetedRider = config.id === 'rider' || config.id === 'red_rider';
  // NPC drivers and passengers load the lighter NPC copy when the asset has one; the player keeps the full model
  const url = (!isPlayer && config.npcGlbUrl) || config.glbUrl || CHARACTER_ASSETS.politician_agbada.glbUrl!;
  const gltf = useGLTF(url) as unknown as GLTF;
  const econ = useEconomy();
  const built = useMemo(() => {
    const seat = [rigSeat[0] + fit[0], rigSeat[1], rigSeat[2] + fit[2]] as const, footY = floor + Math.max(0, fit[1]);
    const { root, model } = cloneCharacterRig(gltf, config);
    // the character's frame (+Z forward): the asset's own rotation offset and scale, as GltfCharacter applies them
    const frame = new THREE.Group();
    frame.rotation.set(config.rotationOffset[0], config.rotationOffset[1], config.rotationOffset[2]);
    frame.scale.fromArray(config.scale).multiplyScalar(fit[3]);
    frame.add(root);
    // the holder is the car's local frame (it becomes a child of the drawn car)
    const holder = new THREE.Group();
    holder.name = name;
    holder.add(frame);

    // If the model embeds a dedicated Sit clip, apply its pose via AnimationMixer;
    // otherwise use the skeletal seatedRig IK fallback.
    const prepared = getPreparedClips(gltf, config);
    const sitBinding = config.clipBindings.seated_idle ?? config.clipBindings.sit_down;
    const sitClipName = sitBinding ? findMatchingClipName(sitBinding, new Set(prepared.clips.keys())) : null;
    const sitClip = sitClipName ? prepared.clips.get(sitClipName) ?? null : null;
    let mixer: THREE.AnimationMixer | null = null;
    if (sitClip) {
      mixer = new THREE.AnimationMixer(model);
      const action = mixer.clipAction(sitClip);
      action.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      mixer.update(0);
    }

    const rig = seatedRig(model, frame, motorcycle);
    // How far the model itself (hair, cap, gele) reaches above its top head bone, measured from the mesh
    // before it is seated. Rigs differ: on some the head-top bone sits well below the top of the hair.
    const top = rig.bones.get('HeadTop_End') ?? rig.bones.get('Head');
    let headAboveBone = 0.03;
    if (top) {
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3();
      model.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isSkinnedMesh) return;
        m.computeBoundingBox();
        if (m.boundingBox) box.union(m.boundingBox.clone().applyMatrix4(m.matrixWorld));
      });
      if (!box.isEmpty()) headAboveBone = THREE.MathUtils.clamp(box.max.y - top.getWorldPosition(new THREE.Vector3()).y, 0.03, 0.35);
    }
    const hipsBone = rig.bones.get('Hips') ?? model;
    const hips = new THREE.Vector3(seat[0], seat[1] + HIP_ABOVE_SEAT, seat[2] + (role === 'driver' ? 0.2 : 0.15));
    const place = () => { holder.updateMatrixWorld(true); const h = hipsBone.getWorldPosition(new THREE.Vector3()); frame.position.add(hips.clone().sub(h)); holder.updateMatrixWorld(true); };
    const targets: SeatTargets = {
      leftHand: new THREE.Vector3(), rightHand: new THREE.Vector3(),
      // feet on the floor ahead of the seat (a driver's at the pedals, under the wheel)
      leftFoot: new THREE.Vector3(seat[0] + 0.13, footY + 0.09, wheel && role === 'driver' ? wheel.centre[2] + 0.08 : seat[2] + 0.62),
      rightFoot: new THREE.Vector3(seat[0] - 0.13, footY + 0.09, wheel && role === 'driver' ? wheel.centre[2] + 0.08 : seat[2] + 0.62),
    };
    const setHands = (angle: number) => {
      if (motorcycle) {
        // the rig's measured grips and pegs (feet on top of them), else the original fixed rider pose
        if (grips) { targets.leftHand.fromArray(grips[0]); targets.rightHand.fromArray(grips[1]); }
        else { targets.leftHand.set(0.31, 1.04, 0.37); targets.rightHand.set(-0.31, 1.04, 0.37); }
        if (pegs) { targets.leftFoot.set(pegs[0][0], pegs[0][1] + 0.03, pegs[0][2]); targets.rightFoot.set(pegs[1][0], pegs[1][1] + 0.03, pegs[1][2]); }
        else { targets.leftFoot.set(0.26, 0.33, -0.16); targets.rightFoot.set(-0.26, 0.33, -0.16); }
      } else if (role === 'driver' && wheel) gripPoints(wheel, angle, targets);
      else { targets.leftHand.set(seat[0] + 0.17, seat[1] + 0.2, seat[2] + 0.38); targets.rightHand.set(seat[0] - 0.17, seat[1] + 0.2, seat[2] + 0.38); } // on the thighs
    };
    setHands(0);
    place();
    if (!sitClip) {
      rig.pose(role, targets, holder);
    }
    // under the roof: lower the body (and seat it again) if the head would touch it
    if (top) {
      const y = top.getWorldPosition(new THREE.Vector3()).y + headAboveBone;
      const over = y - (roof - HEAD_CLEAR);
      if (over > 0) {
        hips.y -= over;
        place();
        if (!sitClip) rig.pose(role, targets, holder);
      }
    }
    // the fit's height comes last, or the roof rule above would undo it
    if (fit[1]) {
      hips.y += fit[1];
      place();
      if (!sitClip) rig.pose(role, targets, holder);
    }
    let mats: THREE.Material[] = [];
    const usesAuthored =
      config.id === 'street_resident' ||
      config.id === 'politician_agbada' ||
      config.id === 'musician_star' ||
      config.id === 'business_mogul' ||
      config.id === 'woman_muslim' ||
      config.id === 'street_guy' || helmetedRider || config.id === 'amara' || config.id === 'zara' || config.id === 'iron_sentinel' || config.id === 'sulex' || config.id === 'kareem' || config.id === 'police_officer' || config.id === 'young_hustler' || config.id === 'taxi_driver' || config.id === 'mama_chidi' || config.id === 'woman_hustler' || config.id === 'mask_man' || config.id === 'shadow_figure' || config.id === 'gost' || config.id === 'street_runner' || config.id === 'ankara_elegance' ||
      config.id === 'woman_ankara' ||
      config.id === 'citizen_female' ||
      url.includes('/models/outfits/');
    if (usesAuthored) {
      const preservesPbr =
        config.glbUrl === POLITICIAN_URL ||
        config.id === 'woman_muslim' ||
        config.id === 'street_guy' || helmetedRider || config.id === 'amara' || config.id === 'zara' || config.id === 'iron_sentinel' || config.id === 'sulex' || config.id === 'kareem' || config.id === 'police_officer' || config.id === 'young_hustler' || config.id === 'taxi_driver' || config.id === 'mama_chidi' || config.id === 'woman_hustler' || config.id === 'mask_man' || config.id === 'shadow_figure' || config.id === 'gost' || config.id === 'street_runner' || config.id === 'ankara_elegance' ||
        config.id === 'woman_ankara' ||
        config.id === 'citizen_female';
      mats = prepareAuthoredOutfitMaterials(
        holder,
        preservesPbr
          ? { preservePbrMaps: true, normalScale: 0.92, envMapIntensity: 0.32,
              metalness: config.id === 'red_rider' ? 0.5 : undefined }
          : { roughness: 0.88, metalness: 0.02, envMapIntensity: 0.2 },
      );
      holder.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false; // the bounds are the bind pose's, not the seated pose's
      });
    } else {
      holder.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh || !m.material) return;
        m.castShadow = false;
        m.frustumCulled = false;
        const cloned = (Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()) as THREE.Material | THREE.Material[];
        m.material = cloned;
        (Array.isArray(cloned) ? cloned : [cloned]).forEach((x) => mats.push(x));
      });
    }
    // the resident face variation is made for the 1.75 m resident rig; the Driver keeps his own authored face
    if (!isPlayer && !helmetedRider && config.id !== 'taxi_driver') {
      styleResident(mats, name, config.id === 'street_resident', 1.75);
      if (role === 'passenger') {
        updateAuthoredOutfitMaterials(mats as THREE.MeshStandardMaterial[], {
          clothColor: config.id === 'musician_star' ? '#982836' : config.id === 'business_mogul' ? '#574035' : '#434970',
        });
      }
    }
    return { holder, model, mixer, hasSitClip: Boolean(sitClip), rig, mats, targets, setHands };
  }, [gltf, config, rigSeat, fit, roof, floor, wheel, motorcycle, grips, pegs, role, name, isPlayer, helmetedRider]);
  useEffect(() => {
    if (!isPlayer) return;
    const stdMats = built.mats.filter((m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial);
    updateAuthoredOutfitMaterials(stdMats, {
      skinTone: econ.wardrobe.skinTone,
      clothColor: econ.wardrobe.clothColor,
    });
    if (helmetedRider) return;
    syncCharacterAccessories(built.holder, {
      fila: econ.wardrobe.filaEquipped,
      shades: econ.wardrobe.shadesEquipped || econ.pillar === 'celebrity',
      chain: econ.wardrobe.chainEquipped || econ.clout >= 200,
    });
  }, [isPlayer, helmetedRider, built.holder, built.mats, econ.wardrobe.skinTone, econ.wardrobe.clothColor, econ.wardrobe.filaEquipped, econ.wardrobe.shadesEquipped, econ.wardrobe.chainEquipped, econ.pillar, econ.clout]);

  useEffect(() => {
    if (import.meta.env.DEV) { const reg = ((window as unknown as { __seated?: Map<string, unknown> }).__seated ??= new Map()); reg.set(name, built); }
    return () => {
      if (built.mixer) {
        built.mixer.stopAllAction();
        built.mixer.uncacheRoot(built.model);
      }
      built.mats.forEach((m) => m.dispose());
      if (import.meta.env.DEV) (window as unknown as { __seated?: Map<string, unknown> }).__seated?.delete(name);
    };
  }, [built, name]);
  const last = useRef(0);
  useFrame((_, delta) => {
    if (built.mixer) {
      built.mixer.update(Math.min(delta, 0.1));
    }
    if (wheelAngle && role === 'driver' && wheel) {
      const w = Math.max(-MAX_WHEEL, Math.min(MAX_WHEEL, wheelAngle()));
      if (built.hasSitClip || Math.abs(w - last.current) >= 0.005) { last.current = w; built.setHands(w); built.rig.arms(built.targets, built.holder); }
    }
    if (opacity) {
      const a = Math.max(0, Math.min(1, opacity()));
      // Use visibility threshold instead of toggling mat.transparent + mat.needsUpdate,
      // which previously triggered synchronous SkinnedMesh shader recompiles during boarding.
      built.holder.visible = a > 0.35;
    } else if (!built.holder.visible) {
      built.holder.visible = true;
    }
  });
  return <>
    <primitive object={built.holder} />
    {isPlayer && <FaceShape root={built.model} />}
    {isPlayer && <GarmentLayer assetId={config.id} root={built.model} equipped={econ.wardrobe.equipped} opacity={opacity} />}
  </>;
};
