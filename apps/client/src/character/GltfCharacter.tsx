import { FaceShape, GarmentLayer } from './CharacterAppearance';
import type { EquippedClothes } from '../wardrobe/catalogue';
import { styleResident } from './residentStyle';
import React, { useEffect, useRef, useMemo, Suspense, Component, ReactNode } from 'react';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useGLTF } from '@react-three/drei';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useFrame } from '@react-three/fiber';
import { CharacterView, CharacterViewProps } from './CharacterView';
import { lowEnd } from '../engine/deviceProfile';
import { PooledLamp } from '../engine/scene/LampPool';
import {
  CHARACTER_ASSETS,
  isNewResident,
  CharacterAssetConfig,
  CharacterAssetId,
  DERIVED_STANDING_CLIP,
  POLITICIAN_AGBADA_URL,
  POLITICIAN_URL,
  PROCEDURAL_IDLE_CLIP,
  StateClipBinding,
  findMatchingClipName,
  resolveCharacterAsset,
  resolveClipBinding,
} from './config/characterAssets';
import type { CareerPillar } from '@naija-life/shared';
import { generateHumanProceduralClips } from './animation/proceduralHumanAnimations';
import { BodyPoseLayer } from './animation/bodyPoses';
import { deriveStandingPoseClip, prepareEmbeddedClips, PreparedClipReport } from './animation/clipPipeline';
import type { CharacterMotion } from '../engine/playerMotion';
import { useEconomy } from '../gameplay/demoEconomy';
import { tipGestureActive } from '../gameplay/cashTip';
import { WEAPONS, useArmory } from '../gameplay/armory';
import { outfitStyleFor } from '../wardrobe/catalogue';
import {
  flashWeaponMuzzle,
  prepareAuthoredOutfitMaterials,
  prepareCharacterDripMaterials,
  syncCharacterAccessories,
  syncCharacterWeapon,
  updateAuthoredOutfitMaterials,
  updateCharacterDripMaterials,
} from './characterStyle';

export interface GltfCharacterProps extends Omit<CharacterViewProps, 'skinTone'> {
  glbUrl?: string | null;
  /** An NPC (street resident, counter staff, passenger): loads the asset's lighter `npcGlbUrl` when it has one. */
  npc?: boolean;
  assetId?: CharacterAssetId;
  /** Optional explicit career pillar override (e.g. during character creation preview). */
  pillar?: CareerPillar;
  /** Legacy playback hint from the state machine; used only for bindings without stride matching. */
  playbackRate?: number;
  /**
   * Per-frame motion read in place every frame (position, rotation, velocity, animation).
   * When set, `position`/`rotationY`/`velocity` props are ignored for placement, and the
   * character never needs a React re-render to move.
   */
  motion?: CharacterMotion;
  /** Optional per-frame LOD state (visibility + animation update stride) for NPCs. */
  lodRef?: React.MutableRefObject<{ visible: boolean; animStride: number }>;
  /** Opacity 0..1 read every frame (getting into or out of a car); this character's materials are its own then. */
  fade?: () => number;
  /** Optional explicit overrides (e.g. during character creation preview or NPC variety). */
  skinTone?: string | null;
  residentId?: string;
  print?: { accent: string; pattern: number };
  clothColor?: string | null;
  outfitId?: string | null;
  clothingEnabled?: boolean;
  /** Wardrobe preview: draw these garments instead of the ones equipped in the save (nothing is bought or saved). */
  previewEquipped?: EquippedClothes;
  filaEquipped?: boolean;
  shadesEquipped?: boolean;
  chainEquipped?: boolean;
}

/** Places its children from a motion object every frame (no React state involved). */
const MotionGroup: React.FC<{
  motion: CharacterMotion;
  lodRef?: React.MutableRefObject<{ visible: boolean; animStride: number }>;
  children: ReactNode;
}> = ({ motion, lodRef, children }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    if (lodRef) {
      g.visible = lodRef.current.visible;
      if (!g.visible) return;
    }
    g.position.copy(motion.position);
    g.rotation.y = motion.rotationY;
  });
  return <group ref={ref}>{children}</group>;
};

interface ErrorBoundaryProps {
  fallback: ReactNode;
  assetName: string;
  glbUrl: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  retries: number;
  errorMessage?: string;
}

/**
 * Catches 404s, model decode failures, and network errors when fetching GLB models.
 * Logs the exact URL/error in console.warn and retries once after clearing useGLTF's cache
 * so transient fetch failures never leave a valid GLB stuck on the blocky fallback.
 */
class GltfErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, retries: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, errorMessage: error?.message || 'Model load failure' };
  }

  componentDidCatch(error: Error) {
    console.warn(
      `[NAIJA Life Asset Pipeline] GLB asset load failed for "${this.props.assetName}" (${this.props.glbUrl}): ${error.message}`
    );
    if (this.state.retries < 1) {
      useGLTF.clear(this.props.glbUrl);
      this.retryTimer = setTimeout(() => {
        this.setState((prev) => ({ hasError: false, retries: prev.retries + 1 }));
      }, 350);
    }
  }

  componentWillUnmount() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  render() {
    if (this.state.hasError) {
      return this.state.retries < 1 ? null : <group>{this.props.fallback}</group>;
    }
    return this.props.children;
  }
}

/** Neutral silhouette shown while the GLB streams in (avoids flashing a different avatar). */
const LoadingSilhouette: React.FC<CharacterViewProps> = ({ position, rotationY }) => (
  <group position={[position.x, position.y, position.z]} rotation={[0, rotationY, 0]}>
    <mesh position={[0, 0.9, 0]}>
      <capsuleGeometry args={[0.24, 1.2, 4, 12]} />
      <meshStandardMaterial color="#9aa7b1" transparent opacity={0.35} roughness={0.8} />
    </mesh>
  </group>
);

/**
 * GltfCharacter loads a rigged GLB and drives it with its embedded clips.
 *
 * - Independent rigs: each instance clones the scene with SkeletonUtils.clone and owns its AnimationMixer.
 * - Clips are bound to gameplay states by exact name in characterAssets.ts; procedural bone animation
 *   is generated only when an asset config explicitly binds PROCEDURAL_IDLE_CLIP.
 * - Locomotion transform is driven solely by LocalPlayer; clip root motion is stripped on load.
 */
export const GltfCharacter: React.FC<GltfCharacterProps> = (props) => {
  const { assetId, gender, glbUrl } = props;
  const econ = useEconomy();

  const activePillar = props.pillar ?? (props.isLocalPlayer ? econ.pillar : undefined);

  // Restrict `citizen_male` strictly to NPC drivers; local players resolve to `musician_star`
  // when Musician/Celebrity pillar or Musician outfit is active, otherwise `politician_agbada`.
  const assetConfig = resolveCharacterAsset(assetId, gender, {
    outfitId: props.outfitId,
    pillar: activePillar,
    allowNpcDriverMesh: !props.isLocalPlayer,
  });

  const targetGlbUrl = glbUrl ?? (props.npc ? assetConfig.npcGlbUrl : undefined) ?? assetConfig.glbUrl ?? CHARACTER_ASSETS.politician_agbada.glbUrl;

  const fallbackViewProps: CharacterViewProps = { ...props, skinTone: props.skinTone ?? undefined };
  const body = !targetGlbUrl ? (
    <CharacterView {...fallbackViewProps} />
  ) : (
    <GltfErrorBoundary
      key={targetGlbUrl}
      glbUrl={targetGlbUrl}
      assetName={assetConfig.displayName}
      fallback={<CharacterView {...fallbackViewProps} />}
    >
      <Suspense fallback={<LoadingSilhouette {...fallbackViewProps} />}>
        <GltfRiggedAvatar {...props} glbUrl={targetGlbUrl} assetConfig={assetConfig} />
      </Suspense>
    </GltfErrorBoundary>
  );
  // With a motion object the children render at the origin and the wrapper moves them.
  return props.motion ? <MotionGroup motion={props.motion} lodRef={props.lodRef}>{body}</MotionGroup> : body;
};

// ---------------------------------------------------------------------------
// Shared per-asset clip preparation (clips are immutable, shared by all instances)
// ---------------------------------------------------------------------------

export interface PreparedCharacterClips {
  clips: Map<string, THREE.AnimationClip>;
  reports: PreparedClipReport[];
}

const preparedClipCache = new WeakMap<GLTF, PreparedCharacterClips>();

export function getPreparedClips(gltf: GLTF, config: CharacterAssetConfig): PreparedCharacterClips {
  const cached = preparedClipCache.get(gltf);
  if (cached) return cached;

  // Prepare against a bind-pose clone so the shared cached scene is never posed.
  const bindPose = SkeletonUtils.clone(gltf.scene);
  const { clips, reports } = prepareEmbeddedClips(gltf.animations, bindPose);
  const byName = new Map<string, THREE.AnimationClip>();
  clips.forEach((clip, i) => {
    if (!reports[i].isStatic) byName.set(clip.name, clip);
  });

  const standing = Object.values(config.clipBindings).find((b) => b?.clip === DERIVED_STANDING_CLIP);
  const standingSourceName = standing?.derivedFrom
    ? findMatchingClipName({ clip: standing.derivedFrom, clipMatch: [standing.derivedFrom, 'walk'] }, new Set(byName.keys()))
    : null;
  const standingSource = standingSourceName ? byName.get(standingSourceName) : undefined;
  if (standingSource) {
    byName.set(DERIVED_STANDING_CLIP, deriveStandingPoseClip(standingSource, bindPose, DERIVED_STANDING_CLIP));
  }

  // Procedural bone animation is only generated for assets that explicitly bind it.
  const usesProceduralIdle = Object.values(config.clipBindings).some((b) => b?.clip === PROCEDURAL_IDLE_CLIP);
  if (usesProceduralIdle) {
    const idle = generateHumanProceduralClips(bindPose).find((c) => c.name === 'idle');
    if (idle) {
      idle.name = PROCEDURAL_IDLE_CLIP;
      byName.set(PROCEDURAL_IDLE_CLIP, idle);
    }
  }

  for (const report of reports) {
    if (report.droppedTracks.length > 0 || report.isStatic) {
      console.info(
        `[NAIJA Life Asset Pipeline] clip "${report.name}": ${report.boundTracks}/${report.trackCount} tracks bound` +
          (report.droppedTracks.length ? `, dropped ${report.droppedTracks.join(', ')}` : '') +
          (report.isStatic ? ', static bind pose (excluded)' : '')
      );
    }
  }

  if (import.meta.env.DEV && byName.size > 0) {
    console.info(
      `[NAIJA Life Asset Pipeline] "${config.displayName}" embedded clips: ${[...byName.keys()].join(', ')}`
    );
  }

  const result = { clips: byName, reports };
  preparedClipCache.set(gltf, result);
  return result;
}

/**
 * Clones a skinned character with its own skeleton, centred on the hips and
 * grounded using the asset's ground offset.
 */
export function cloneCharacterRig(gltf: GLTF, config: CharacterAssetConfig) {
  const model = SkeletonUtils.clone(gltf.scene) as THREE.Group;
  model.updateMatrixWorld(true);

  let hips: THREE.Bone | null = null;
  let hasSkinned = false;
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) hasSkinned = true;
  });
  const strayCubes: THREE.Object3D[] = [];
  model.traverse((o) => {
    if (!hips && (o as THREE.Bone).isBone && !(o.parent as THREE.Bone | null)?.isBone) hips = o as THREE.Bone;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      // Strip stray unskinned Blender default Cube helper meshes if the GLB has a real skinned rig
      if (hasSkinned && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && /^cube(\.\d+)?$/i.test(mesh.name)) {
        strayCubes.push(mesh);
        return;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  for (const c of strayCubes) c.parent?.remove(c);

  const hipsWorld = hips ? (hips as THREE.Bone).getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  model.position.set(-hipsWorld.x, config.groundOffset, -hipsWorld.z);

  const root = new THREE.Group();
  root.name = 'Character_Rig_Root';
  root.add(model);
  return { root, model };
}

// ---------------------------------------------------------------------------
// Animation controller (one per character instance)
// ---------------------------------------------------------------------------

interface ProceduralLocomotionBones {
  hips: THREE.Bone | null;
  hipsRestY: number;
  spine: THREE.Bone | null;
  spine1: THREE.Bone | null;
  spine2: THREE.Bone | null;
  leftUpLeg: THREE.Bone | null;
  rightUpLeg: THREE.Bone | null;
  leftLeg: THREE.Bone | null;
  rightLeg: THREE.Bone | null;
  leftShoulder: THREE.Bone | null;
  leftArm: THREE.Bone | null;
  leftForeArm: THREE.Bone | null;
  leftHand: THREE.Bone | null;
  rightArm: THREE.Bone | null;
  restPos: Map<THREE.Bone, THREE.Vector3>;
  restQuat: Map<THREE.Bone, THREE.Quaternion>;
  restQuatInv: Map<THREE.Bone, THREE.Quaternion>;
}

function findRigBone(root: THREE.Object3D, suffix: string): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  root.traverse((o) => {
    if (found || !(o as THREE.Bone).isBone) return;
    if (o.name === suffix || o.name.endsWith(`:${suffix}`)) {
      found = o as THREE.Bone;
    }
  });
  return found;
}

function captureLocomotionBones(model: THREE.Object3D): ProceduralLocomotionBones | null {
  const hips = findRigBone(model, 'Hips');
  const spine = findRigBone(model, 'Spine');
  const spine1 = findRigBone(model, 'Spine1');
  const spine2 = findRigBone(model, 'Spine2');
  const leftUpLeg = findRigBone(model, 'LeftUpLeg');
  const rightUpLeg = findRigBone(model, 'RightUpLeg');
  const leftLeg = findRigBone(model, 'LeftLeg');
  const rightLeg = findRigBone(model, 'RightLeg');
  const leftShoulder = findRigBone(model, 'LeftShoulder');
  const leftArm = findRigBone(model, 'LeftArm');
  const leftForeArm = findRigBone(model, 'LeftForeArm');
  const leftHand = findRigBone(model, 'LeftHand');
  const rightArm = findRigBone(model, 'RightArm');
  if (!leftUpLeg && !rightUpLeg) return null;
  const restPos = new Map<THREE.Bone, THREE.Vector3>();
  const restQuat = new Map<THREE.Bone, THREE.Quaternion>();
  const restQuatInv = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of [
    hips,
    spine,
    spine1,
    spine2,
    leftUpLeg,
    rightUpLeg,
    leftLeg,
    rightLeg,
    leftShoulder,
    leftArm,
    leftForeArm,
    leftHand,
    rightArm,
  ]) {
    if (b) {
      restPos.set(b, b.position.clone());
      const q = b.quaternion.clone();
      restQuat.set(b, q);
      restQuatInv.set(b, q.clone().invert());
    }
  }
  return {
    hips,
    hipsRestY: hips ? hips.position.y : 0,
    spine,
    spine1,
    spine2,
    leftUpLeg,
    rightUpLeg,
    leftLeg,
    rightLeg,
    leftShoulder,
    leftArm,
    leftForeArm,
    leftHand,
    rightArm,
    restPos,
    restQuat,
    restQuatInv,
  };
}

export class CharacterAnimator {
  readonly mixer: THREE.AnimationMixer;
  private current: THREE.AnimationAction | null = null;
  private readonly locomotionBones: ProceduralLocomotionBones | null;
  private walkPhase = 0;
  private proceduralBlend = 0;
  private readonly _axisX = new THREE.Vector3(1, 0, 0);
  private readonly _axisZ = new THREE.Vector3(0, 0, 1);
  private readonly _qDelta = new THREE.Quaternion();
  private readonly _qAbduct = new THREE.Quaternion();
  private readonly _qTarget = new THREE.Quaternion();
  private readonly _qRel = new THREE.Quaternion();
  private readonly _eulerRel = new THREE.Euler(0, 0, 0, 'XYZ');

  constructor(
    private readonly model: THREE.Object3D,
    private readonly clips: Map<string, THREE.AnimationClip>,
    private readonly config: CharacterAssetConfig
  ) {
    this.mixer = new THREE.AnimationMixer(model);
    this.locomotionBones = captureLocomotionBones(model);
  }

  get activeClipName(): string | null {
    return this.current?.getClip().name ?? null;
  }

  get activeTimeScale(): number {
    return this.current?.getEffectiveTimeScale() ?? 0;
  }

  /** True when the GLB contains a dedicated authored clip for `state` (exact or substring-matched, not a fallback clip). */
  hasDedicatedClip(state: Parameters<typeof resolveClipBinding>[0]): boolean {
    const binding = this.config.clipBindings[state];
    if (!binding) return false;
    return findMatchingClipName(binding, new Set(this.clips.keys())) !== null;
  }

  /** Plays the binding for `state`; cross-fades only when the clip changes. */
  update(state: Parameters<typeof resolveClipBinding>[0], horizontalSpeed: number, delta: number, legacyRate = 1) {
    const isLocomotion = state === 'walk' || state === 'run' || state === 'turn';
    const useProceduralLocomotion = Boolean(
      isLocomotion && !this.hasDedicatedClip(state) && this.locomotionBones,
    );

    const binding = resolveClipBinding(state, this.config, new Set(this.clips.keys()));
    const isFallbackIdle = Boolean(
      binding && this.config.fallbackClip && binding.clip === this.config.fallbackClip && !this.hasDedicatedClip('idle'),
    );

    if (useProceduralLocomotion) {
      const blendK = 1 - Math.exp(-10 * delta);
      this.proceduralBlend = THREE.MathUtils.lerp(this.proceduralBlend, 1, blendK);
      if (this.current) {
        const mixerWeight = Math.max(0, 1 - this.proceduralBlend);
        this.current.setEffectiveWeight(mixerWeight);
        if (mixerWeight > 0.01) {
          this.mixer.update(delta);
        }
      }
      this.applyProceduralLocomotion(state, horizontalSpeed, delta, this.proceduralBlend);
      this.enforceAgbadaLeftArmClearance();
      return;
    }

    if (this.proceduralBlend > 0.001) {
      const blendK = 1 - Math.exp(-8 * delta);
      this.proceduralBlend = THREE.MathUtils.lerp(this.proceduralBlend, 0, blendK);
      if (this.proceduralBlend < 0.01) this.proceduralBlend = 0;
    }

    if (binding) {
      const target = isFallbackIdle ? 0.28 : this.targetTimeScale(binding, horizontalSpeed, legacyRate);
      if (!this.current || this.current.getClip().name !== binding.clip) {
        this.play(binding, target);
      } else {
        const k = 1 - Math.exp(-10 * delta);
        this.current.timeScale = THREE.MathUtils.lerp(this.current.timeScale, target, k);
      }
      if (this.current) {
        this.current.setEffectiveWeight(1 - this.proceduralBlend);
      }
    }
    this.mixer.update(delta);

    if (this.proceduralBlend > 0.001 && this.locomotionBones) {
      this.blendOutProceduralPose(this.proceduralBlend);
    }
    this.stabilizeChest(state);
    this.enforceAgbadaLeftArmClearance();
  }

  /**
   * Keeps the chest/spine upright and still: 100% locked to rest pose when standing idle
   * (zero chest breathing, hunching, or sway) and 75% stabilized during locomotion.
   */
  private stabilizeChest(state: Parameters<typeof resolveClipBinding>[0]) {
    const bones = this.locomotionBones;
    if (!bones) return;
    const isStill = state === 'idle' || state === 'stand_up';
    const stabilizeFactor = isStill ? 1.0 : 0.75;
    for (const b of [bones.spine, bones.spine1, bones.spine2]) {
      if (!b) continue;
      const restQ = bones.restQuat.get(b);
      const restP = bones.restPos.get(b);
      if (restQ) {
        if (isStill) b.quaternion.copy(restQ);
        else b.quaternion.slerp(restQ, stabilizeFactor);
      }
      if (restP) {
        if (isStill) b.position.copy(restP);
        else b.position.lerp(restP, stabilizeFactor);
      }
    }
    if (isStill && bones.hips) {
      const hipsRestP = bones.restPos.get(bones.hips);
      if (hipsRestP) bones.hips.position.copy(hipsRestP);
    }
  }

  private enforceAgbadaLeftArmClearance() {
    // Only the old agbada model (robe sleeve); the politician itself now uses a different model.
    if (this.config.glbUrl !== POLITICIAN_AGBADA_URL || !this.locomotionBones) return;
    const bones = this.locomotionBones;
    this.clampBoneRelative(bones.leftShoulder, -0.25, 0.25, -0.25, 0.25, -0.25, 0.25, 0, 0);
    this.clampBoneRelative(bones.leftArm, -0.55, 0.55, -0.45, 0.45, -0.35, 0.6, 0.05, 0.12);
    this.clampBoneRelative(bones.leftForeArm, -0.65, 0.65, -0.5, 0.5, -0.4, 0.4, 0, 0);
    this.clampBoneRelative(bones.leftHand, -0.4, 0.4, -0.35, 0.35, -0.35, 0.35, 0, 0);
  }

  private clampBoneRelative(
    bone: THREE.Bone | null,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    offsetX: number,
    offsetZ: number,
  ) {
    if (!bone || !this.locomotionBones) return;
    const rest = this.locomotionBones.restQuat.get(bone);
    const restInv = this.locomotionBones.restQuatInv.get(bone);
    if (!rest || !restInv) return;
    this._qRel.copy(restInv).multiply(bone.quaternion);
    this._eulerRel.setFromQuaternion(this._qRel, 'XYZ');
    this._eulerRel.x = THREE.MathUtils.clamp(this._eulerRel.x + offsetX, minX, maxX);
    this._eulerRel.y = THREE.MathUtils.clamp(this._eulerRel.y, minY, maxY);
    this._eulerRel.z = THREE.MathUtils.clamp(this._eulerRel.z + offsetZ, minZ, maxZ);
    this._qRel.setFromEuler(this._eulerRel);
    bone.quaternion.copy(rest).multiply(this._qRel);
  }

  private applyProceduralLocomotion(
    state: Parameters<typeof resolveClipBinding>[0],
    horizontalSpeed: number,
    delta: number,
    weight: number,
  ) {
    const bones = this.locomotionBones;
    if (!bones) return;

    const isRun = state === 'run' || horizontalSpeed > 2.05;
    const effectiveSpeed = Math.max(horizontalSpeed, isRun ? 2.4 : 1.15);
    const strideLen = isRun ? 1.55 : 1.25;
    this.walkPhase = (this.walkPhase + (effectiveSpeed / strideLen) * Math.PI * 2 * delta) % (Math.PI * 2);

    const s = Math.sin(this.walkPhase);
    const legAmp = isRun ? 0.75 : 0.45;
    const armAmp = 0.25;

    this.applyBoneAngle(bones.leftUpLeg, bones.restQuat, s * legAmp, 0, weight);
    this.applyBoneAngle(bones.rightUpLeg, bones.restQuat, -s * legAmp, 0, weight);

    const leftKnee = Math.max(0, -s) * 0.65;
    const rightKnee = Math.max(0, s) * 0.65;
    this.applyBoneAngle(bones.leftLeg, bones.restQuat, leftKnee, 0, weight);
    this.applyBoneAngle(bones.rightLeg, bones.restQuat, rightKnee, 0, weight);

    this.applyBoneAngle(bones.leftArm, bones.restQuat, -s * armAmp, 0.12, weight);
    this.applyBoneAngle(bones.rightArm, bones.restQuat, s * armAmp, -0.12, weight);

    if (bones.hips) {
      const bob = Math.abs(Math.sin(this.walkPhase)) * 0.025 * weight;
      bones.hips.position.y = bones.hipsRestY + bob;
    }
  }

  private applyBoneAngle(
    bone: THREE.Bone | null,
    restQuat: Map<THREE.Bone, THREE.Quaternion>,
    xRad: number,
    zOutRad: number,
    weight: number,
  ) {
    if (!bone) return;
    const rest = restQuat.get(bone);
    if (!rest) return;
    this._qTarget.copy(rest);
    if (zOutRad !== 0) {
      this._qAbduct.setFromAxisAngle(this._axisZ, zOutRad);
      this._qTarget.multiply(this._qAbduct);
    }
    this._qDelta.setFromAxisAngle(this._axisX, xRad);
    this._qTarget.multiply(this._qDelta);
    bone.quaternion.slerp(this._qTarget, Math.min(1, weight));
  }

  private blendOutProceduralPose(remainingWeight: number) {
    const bones = this.locomotionBones;
    if (!bones) return;
    if (bones.hips) {
      bones.hips.position.y = THREE.MathUtils.lerp(bones.hips.position.y, bones.hipsRestY, 1 - remainingWeight);
    }
  }

  private targetTimeScale(binding: StateClipBinding, speed: number, legacyRate: number): number {
    if (binding.groundSpeed) {
      const raw = speed / binding.groundSpeed;
      return THREE.MathUtils.clamp(raw, binding.minTimeScale ?? 0.5, binding.maxTimeScale ?? 3);
    }
    return (binding.timeScale ?? 1) * (binding.clip === PROCEDURAL_IDLE_CLIP ? 1 : legacyRate);
  }

  private play(binding: StateClipBinding, timeScale: number) {
    const clip = this.clips.get(binding.clip);
    if (!clip) return;
    const next = this.mixer.clipAction(clip);
    next.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).play();
    next.timeScale = timeScale;
    if (this.current) this.current.crossFadeTo(next, this.config.crossFadeSeconds, false);
    this.current = next;
  }

  /** Jumps an action to a normalised time — used by the clip preview tool. */
  seek(clipName: string, normalisedTime: number) {
    const clip = this.clips.get(clipName);
    if (!clip) return;
    this.mixer.stopAllAction();
    const action = this.mixer.clipAction(clip);
    action.reset().play();
    action.paused = true;
    action.time = normalisedTime * clip.duration;
    this.current = action;
    this.mixer.update(0);
  }

  playClip(clipName: string, timeScale = 1) {
    const clip = this.clips.get(clipName);
    if (!clip) return;
    this.mixer.stopAllAction();
    const action = this.mixer.clipAction(clip);
    action.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    action.timeScale = timeScale;
    this.current = action;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    this.current = null;
  }
}

interface GltfRiggedAvatarInternalProps extends GltfCharacterProps {
  glbUrl: string;
  assetConfig: CharacterAssetConfig;
}

const GltfRiggedAvatar: React.FC<GltfRiggedAvatarInternalProps> = (props) => {
  const { glbUrl, assetConfig, animation, position, rotationY, velocity, playbackRate = 1.0 } = props;
  const econ = useEconomy();
  const armoryState = useArmory();

  const gltf = useGLTF(glbUrl) as unknown as GLTF;
  const prepared = useMemo(() => getPreparedClips(gltf, assetConfig), [gltf, assetConfig]);
  const rig = useMemo(() => cloneCharacterRig(gltf, assetConfig), [gltf, assetConfig]);
  // a fading or local player character gets its own cloned materials (shared ones serve NPCs);
  // authored-outfit models (politician_agbada) clone without the blue drip-tint shader and
  // neutralize glossy baked roughness/metalness maps so white cotton/linen reads evenly.
  const fade = props.fade;
  const usesAuthoredOutfitTextures =
    assetConfig.id === 'street_resident' ||
    isNewResident(assetConfig.id) ||
    assetConfig.id === 'amara' || assetConfig.id === 'zara' || assetConfig.id === 'iron_sentinel' || assetConfig.id === 'sulex' || assetConfig.id === 'kareem' || assetConfig.id === 'police_officer' || assetConfig.id === 'young_hustler' || assetConfig.id === 'taxi_driver' || assetConfig.id === 'mama_chidi' || assetConfig.id === 'woman_hustler' || assetConfig.id === 'mask_man' || assetConfig.id === 'shadow_figure' || assetConfig.id === 'gost' || assetConfig.id === 'street_runner' || assetConfig.id === 'ankara_elegance' ||
    assetConfig.id === 'politician_agbada' ||
    assetConfig.id === 'musician_star' ||
    assetConfig.id === 'business_mogul' ||
    assetConfig.id === 'woman_muslim' ||
    assetConfig.id === 'woman_ankara' ||
    assetConfig.id === 'citizen_female' ||
    glbUrl.includes('/models/outfits/');
  const preservesAuthoredPbr =
    isNewResident(assetConfig.id) ||
    assetConfig.glbUrl === POLITICIAN_URL ||
    assetConfig.id === 'amara' || assetConfig.id === 'zara' || assetConfig.id === 'iron_sentinel' || assetConfig.id === 'sulex' || assetConfig.id === 'kareem' || assetConfig.id === 'police_officer' || assetConfig.id === 'young_hustler' || assetConfig.id === 'taxi_driver' || assetConfig.id === 'mama_chidi' || assetConfig.id === 'woman_hustler' || assetConfig.id === 'mask_man' || assetConfig.id === 'shadow_figure' || assetConfig.id === 'gost' || assetConfig.id === 'street_runner' || assetConfig.id === 'ankara_elegance' ||
    assetConfig.id === 'woman_muslim' ||
    assetConfig.id === 'woman_ankara' ||
    assetConfig.id === 'citizen_female';
  const needsOwnMats = Boolean(fade || props.isLocalPlayer || usesAuthoredOutfitTextures);
  const ownedMats = useMemo(() => {
    if (!needsOwnMats) return [];
    if (usesAuthoredOutfitTextures) {
      const materials = prepareAuthoredOutfitMaterials(rig.root, preservesAuthoredPbr
        ? {
            preservePbrMaps: true,
            print: props.print,
            metalness: assetConfig.id === 'red_rider' ? 0.5 : undefined,
            normalScale: 0.92,
            envMapIntensity: 0.32,
          }
        : {
            roughness: 0.88,
            metalness: 0.02,
            envMapIntensity: 0.2,
          });
      if (props.residentId && !isNewResident(assetConfig.id)) styleResident(materials, props.residentId, assetConfig.id === 'street_resident', props.gender === 'male' ? 1.75 : 1.7);
      return materials;
    }
    return prepareCharacterDripMaterials(rig.root);
  }, [rig, needsOwnMats, usesAuthoredOutfitTextures, preservesAuthoredPbr, props.print, props.residentId, props.gender, assetConfig.id]);
  useEffect(() => () => ownedMats.forEach((m) => m.dispose()), [ownedMats]);

  const activeOutfitId = props.outfitId;
  const activeSkinToneOverride =
    props.isLocalPlayer && props.motion
      ? (econ.wardrobe.skinTone ?? props.skinTone ?? null)
      : props.skinTone !== undefined
        ? props.skinTone
        : props.isLocalPlayer
          ? econ.wardrobe.skinTone
          : null;
  const activeClothColor =
    props.clothColor !== undefined
      ? props.clothColor
      : props.isLocalPlayer
        ? econ.wardrobe.clothColor
        : null;
  const activeSkinTone = activeSkinToneOverride ?? '#5c3324';
  const activeStyle = useMemo(
    () => outfitStyleFor(activeOutfitId, props.shirtColor ?? '#2f6f9f'),
    [activeOutfitId, props.shirtColor],
  );
  const filaOn = props.filaEquipped ?? (props.isLocalPlayer ? econ.wardrobe.filaEquipped : false);
  const shadesOn = props.shadesEquipped ?? (props.isLocalPlayer ? (econ.wardrobe.shadesEquipped || (econ.pillar === 'celebrity' && !isNewResident(assetConfig.id))) : false);
  const chainOn = props.chainEquipped ?? (props.isLocalPlayer ? (econ.wardrobe.chainEquipped || econ.clout >= 200) : false);

  useEffect(() => {
    if (usesAuthoredOutfitTextures) {
      updateAuthoredOutfitMaterials(ownedMats, {
        skinTone: activeSkinToneOverride,
        clothColor: activeClothColor,
      });
    } else if (props.isLocalPlayer) {
      updateCharacterDripMaterials(ownedMats, {
        skinTone: activeSkinTone,
        topColor: activeStyle.topColor,
        bottomColor: activeStyle.bottomColor,
        roughness: activeStyle.roughness,
        metalness: activeStyle.metalness,
      });
    }
    if (props.isLocalPlayer && assetConfig.id !== 'red_rider') {
      syncCharacterAccessories(rig.root, {
        fila: filaOn,
        shades: shadesOn,
        chain: chainOn,
      });
    }
  }, [
    props.isLocalPlayer,
    assetConfig.id,
    usesAuthoredOutfitTextures,
    ownedMats,
    rig.root,
    activeSkinTone,
    activeSkinToneOverride,
    activeClothColor,
    activeStyle,
    filaOn,
    shadesOn,
    chainOn,
  ]);

  const heldWeaponKind = props.isLocalPlayer && armoryState.equippedWeapon !== 'none'
    ? WEAPONS[armoryState.equippedWeapon].meshKind
    : 'none';
  useEffect(() => {
    if (!props.isLocalPlayer) return;
    syncCharacterWeapon(rig.root, heldWeaponKind);
  }, [props.isLocalPlayer, rig.root, heldWeaponKind]);

  useEffect(() => {
    if (!props.isLocalPlayer || armoryState.lastShotSeq === 0) return;
    flashWeaponMuzzle(rig.root);
  }, [props.isLocalPlayer, rig.root, armoryState.lastShotSeq]);

  const animator = useMemo(
    () => new CharacterAnimator(rig.model, prepared.clips, assetConfig),
    [rig, prepared, assetConfig]
  );

  useEffect(() => {
    if (import.meta.env.DEV && props.isLocalPlayer) {
      (window as unknown as { __localAnimator?: CharacterAnimator }).__localAnimator = animator;
    }
    return () => animator.dispose();
  }, [animator, props.isLocalPlayer]);

  // Latest inputs: read from the motion object when there is one (updated in place every
  // frame), otherwise from props.
  const inputRef = useRef({ animation, velocity, playbackRate });
  inputRef.current = { animation, velocity, playbackRate };
  const motion = props.motion;
  const lodRef = props.lodRef;
  const lodFrameRef = useRef(0);
  const lodAccumRef = useRef(0);

  // Poses made in code (wave, thumbs up, point, sit, lie: animation/bodyPoses.ts), laid over the mixer's pose
  const tiltRef = useRef<THREE.Group>(null);
  const poseLayerRef = useRef<BodyPoseLayer | null>(null);
  useEffect(() => { poseLayerRef.current = null; }, [rig]);
  const posePass = (delta: number) => {
    const tilt = tiltRef.current;
    if (!motion || !tilt) return;
    if (!poseLayerRef.current) poseLayerRef.current = new BodyPoseLayer(rig.root, tilt);
    const layer = poseLayerRef.current;
    if (layer.usable && (motion.pose || layer.state.weight > 0)) layer.apply(motion.pose ?? null, delta);
  };

  useFrame((_, delta) => {
    if (lodRef) {
      const { visible, animStride } = lodRef.current;
      if (!visible || animStride <= 0) {
        lodAccumRef.current = 0;
        return;
      }
      if (animStride > 1) {
        lodAccumRef.current += delta;
        lodFrameRef.current = (lodFrameRef.current + 1) % animStride;
        if (lodFrameRef.current !== 0) return;
      }
    }
    const stepDelta = lodRef && lodRef.current.animStride > 1 ? Math.min(lodAccumRef.current, 0.2) : Math.min(delta, 0.1);
    lodAccumRef.current = 0;

    if (fade && ownedMats.length) {
      const a = Math.max(0, Math.min(1, fade()));
      for (const m of ownedMats) { const t = a < 0.999; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } m.opacity = a; }
    }
    // Handing a cash tip over: only while standing, so the character never slides across the ground in a standing pose.
    const tipping = Boolean(props.isLocalPlayer && assetConfig.clipBindings.give_cash && tipGestureActive());
    if (motion) {
      const animState = tipping && Math.hypot(motion.velocity.x, motion.velocity.z) < 0.3 ? 'give_cash' : motion.animation;
      // a pose made in code stands on the idle clip (the character's own "wave" binding may be a dance)
      const posed = motion.pose && poseLayerRef.current?.usable;
      animator.update(posed ? 'idle' : animState, posed ? 0 : Math.hypot(motion.velocity.x, motion.velocity.z), stepDelta, motion.playbackRate);
      posePass(stepDelta);
      return;
    }
    const { animation: state, velocity: v, playbackRate: rate } = inputRef.current;
    animator.update(tipping && Math.hypot(v.x, v.z) < 0.3 ? 'give_cash' : state, Math.hypot(v.x, v.z), stepDelta, rate);
  });

  const { rotationOffset, scale } = assetConfig;

  return (
    <group
      position={[position.x, position.y, position.z]}
      rotation={[rotationOffset[0], rotationY + rotationOffset[1], rotationOffset[2]]}
      scale={scale}
      userData={{ characterAnimator: animator }}
    >
      <group ref={tiltRef}>
        <primitive object={rig.root} />
        {props.isLocalPlayer && <FaceShape root={rig.root} />}
        {props.clothingEnabled && <GarmentLayer assetId={assetConfig.id} root={rig.root} equipped={props.previewEquipped ?? econ.wardrobe.equipped} opacity={fade} />}
      </group>
      {/* Not on low-end phones: every light is paid for by every lit pixel of the scene. */}
      {props.isLocalPlayer && usesAuthoredOutfitTextures && !lowEnd && (
        <>
          {/* Soft front-3/4 fill so eyes, nose, lips, and hijab folds read cleanly in daylight and shade */}
          <PooledLamp
            position={[0.26, 1.56, 0.78]}
            intensity={0.72}
            distance={2.6}
            decay={2}
            color="#fff4e6"
          />
          {/* Subtle back-side rim to separate hijab & shoulder contours without harsh specular seams */}
          <PooledLamp
            position={[-0.55, 1.78, -0.55]}
            intensity={0.34}
            distance={2.4}
            decay={2}
            color="#ffe9cf"
          />
        </>
      )}
    </group>
  );
};
