import React, { useEffect, useRef, useMemo, Suspense, Component, ReactNode } from 'react';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { useGLTF } from '@react-three/drei';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { useFrame } from '@react-three/fiber';
import { CharacterView, CharacterViewProps } from './CharacterView';
import {
  CHARACTER_ASSETS,
  CharacterAssetConfig,
  DERIVED_STANDING_CLIP,
  PROCEDURAL_IDLE_CLIP,
  StateClipBinding,
  resolveCharacterAsset,
  resolveClipBinding,
} from './config/characterAssets';
import { generateHumanProceduralClips } from './animation/proceduralHumanAnimations';
import { deriveStandingPoseClip, prepareEmbeddedClips, PreparedClipReport } from './animation/clipPipeline';
import type { CharacterMotion } from '../engine/playerMotion';
import { useEconomy } from '../gameplay/demoEconomy';
import { WEAPONS, useArmory } from '../gameplay/armory';
import { outfitStyleFor } from '../wardrobe/catalogue';
import {
  flashWeaponMuzzle,
  prepareCharacterDripMaterials,
  syncCharacterAccessories,
  syncCharacterWeapon,
  updateCharacterDripMaterials,
} from './characterStyle';

export interface GltfCharacterProps extends CharacterViewProps {
  glbUrl?: string | null;
  assetId?: 'citizen_female' | 'citizen_male';
  /** Legacy playback hint from the state machine; used only for bindings without stride matching. */
  playbackRate?: number;
  /**
   * Per-frame motion read in place every frame (position, rotation, velocity, animation).
   * When set, `position`/`rotationY`/`velocity` props are ignored for placement, and the
   * character never needs a React re-render to move.
   */
  motion?: CharacterMotion;
  /** Opacity 0..1 read every frame (getting into or out of a car); this character's materials are its own then. */
  fade?: () => number;
  /** Optional explicit overrides (e.g. during character creation preview). */
  skinTone?: string;
  outfitId?: string | null;
  filaEquipped?: boolean;
  shadesEquipped?: boolean;
  chainEquipped?: boolean;
}

/** Places its children from a motion object every frame (no React state involved). */
const MotionGroup: React.FC<{ motion: CharacterMotion; children: ReactNode }> = ({ motion, children }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    g.position.copy(motion.position);
    g.rotation.y = motion.rotationY;
  });
  return <group ref={ref}>{children}</group>;
};

interface ErrorBoundaryProps {
  fallback: ReactNode;
  assetName: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage?: string;
}

/**
 * Catches 404s, model decode failures, and network errors when fetching GLB models
 * and safely renders the procedural African citizen avatar fallback.
 */
class GltfErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'Model load failure' };
  }

  componentDidCatch(error: Error) {
    console.error(
      `[NAIJA Life Asset Pipeline] GLB asset load failed for "${this.props.assetName}". Error: ${error.message}`
    );
  }

  render() {
    if (this.state.hasError) {
      return (
        <group>
          {this.props.fallback}
          {/* Visual development notification floating above fallback */}
          <mesh position={[0, 2.2, 0]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <meshBasicMaterial color="#ef4444" />
          </mesh>
        </group>
      );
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

  const assetConfig = resolveCharacterAsset(assetId, gender);

  const targetGlbUrl = glbUrl !== undefined ? glbUrl : assetConfig.glbUrl;

  const body = !targetGlbUrl ? (
    <CharacterView {...props} />
  ) : (
    <GltfErrorBoundary assetName={assetConfig.displayName} fallback={<CharacterView {...props} />}>
      <Suspense fallback={<LoadingSilhouette {...props} />}>
        <GltfRiggedAvatar {...props} glbUrl={targetGlbUrl} assetConfig={assetConfig} />
      </Suspense>
    </GltfErrorBoundary>
  );
  // With a motion object the children render at the origin and the wrapper moves them.
  return props.motion ? <MotionGroup motion={props.motion}>{body}</MotionGroup> : body;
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
  const standingSource = standing?.derivedFrom ? byName.get(standing.derivedFrom) : undefined;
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
  model.traverse((o) => {
    if (!hips && (o as THREE.Bone).isBone && !(o.parent as THREE.Bone | null)?.isBone) hips = o as THREE.Bone;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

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

export class CharacterAnimator {
  readonly mixer: THREE.AnimationMixer;
  private current: THREE.AnimationAction | null = null;

  constructor(
    private readonly model: THREE.Object3D,
    private readonly clips: Map<string, THREE.AnimationClip>,
    private readonly config: CharacterAssetConfig
  ) {
    this.mixer = new THREE.AnimationMixer(model);
  }

  get activeClipName(): string | null {
    return this.current?.getClip().name ?? null;
  }

  get activeTimeScale(): number {
    return this.current?.getEffectiveTimeScale() ?? 0;
  }

  /** Plays the binding for `state`; cross-fades only when the clip changes. */
  update(state: Parameters<typeof resolveClipBinding>[0], horizontalSpeed: number, delta: number, legacyRate = 1) {
    const binding = resolveClipBinding(state, this.config, new Set(this.clips.keys()));
    if (binding) {
      const target = this.targetTimeScale(binding, horizontalSpeed, legacyRate);
      if (!this.current || this.current.getClip().name !== binding.clip) {
        this.play(binding, target);
      } else {
        // Smooth playback-rate changes (walk ↔ run share a clip, so this is the whole transition).
        const k = 1 - Math.exp(-10 * delta);
        this.current.timeScale = THREE.MathUtils.lerp(this.current.timeScale, target, k);
      }
    }
    this.mixer.update(delta);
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
  // a fading or local player character gets its own cloned materials (shared ones serve NPCs)
  const fade = props.fade;
  const needsOwnMats = Boolean(fade || props.isLocalPlayer);
  const ownedMats = useMemo(() => {
    if (!needsOwnMats) return [];
    return prepareCharacterDripMaterials(rig.root);
  }, [rig, needsOwnMats]);
  useEffect(() => () => ownedMats.forEach((m) => m.dispose()), [ownedMats]);

  const activeOutfitId = props.outfitId !== undefined ? props.outfitId : (props.isLocalPlayer ? (econ.wardrobe.equippedOutfitId ?? econ.wardrobe.selected?.outfitId) : null);
  const activeSkinTone = props.skinTone ?? (props.isLocalPlayer ? '#5c3324' : '#5c3324');
  const activeStyle = useMemo(
    () => outfitStyleFor(activeOutfitId, props.shirtColor ?? '#2f6f9f'),
    [activeOutfitId, props.shirtColor],
  );
  const filaOn = props.filaEquipped ?? (props.isLocalPlayer ? econ.wardrobe.filaEquipped : false);
  const shadesOn = props.shadesEquipped ?? (props.isLocalPlayer ? (econ.wardrobe.shadesEquipped || econ.pillar === 'celebrity') : false);
  const chainOn = props.chainEquipped ?? (props.isLocalPlayer ? (econ.wardrobe.chainEquipped || econ.clout >= 200) : false);

  useEffect(() => {
    if (!props.isLocalPlayer) return;
    updateCharacterDripMaterials(ownedMats, {
      skinTone: activeSkinTone,
      topColor: activeStyle.topColor,
      bottomColor: activeStyle.bottomColor,
      roughness: activeStyle.roughness,
      metalness: activeStyle.metalness,
    });
    syncCharacterAccessories(rig.root, {
      fila: filaOn,
      shades: shadesOn,
      chain: chainOn,
    });
  }, [props.isLocalPlayer, ownedMats, rig.root, activeSkinTone, activeStyle, filaOn, shadesOn, chainOn]);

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

  useFrame((_, delta) => {
    if (fade && ownedMats.length) {
      const a = Math.max(0, Math.min(1, fade()));
      for (const m of ownedMats) { const t = a < 0.999; if (m.transparent !== t) { m.transparent = t; m.depthWrite = !t; m.needsUpdate = true; } m.opacity = a; }
    }
    if (motion) {
      animator.update(motion.animation, Math.hypot(motion.velocity.x, motion.velocity.z), Math.min(delta, 0.1), motion.playbackRate);
      return;
    }
    const { animation: state, velocity: v, playbackRate: rate } = inputRef.current;
    animator.update(state, Math.hypot(v.x, v.z), Math.min(delta, 0.1), rate);
  });

  const { rotationOffset, scale } = assetConfig;

  return (
    <group
      position={[position.x, position.y, position.z]}
      rotation={[rotationOffset[0], rotationY + rotationOffset[1], rotationOffset[2]]}
      scale={scale}
      userData={{ characterAnimator: animator }}
    >
      <primitive object={rig.root} />
    </group>
  );
};

// Start streaming the default character as soon as the module loads.
useGLTF.preload(CHARACTER_ASSETS.citizen_male.glbUrl!);
