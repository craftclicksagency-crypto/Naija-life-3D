import * as THREE from 'three';

/**
 * Embedded-clip preparation for rigged GLB characters.
 *
 * Runs once per loaded asset (clips are immutable and shared between instances;
 * every character still gets its own skeleton clone and AnimationMixer).
 *
 *  1. Target validation: every track must bind to a bone of the active skeleton.
 *     Tracks aimed at other nodes (e.g. the Blender armature object, which some
 *     exports animate with a fixed world offset) are dropped.
 *  2. Motion detection: clips whose bone tracks never leave the bind pose are
 *     flagged `isStatic` so they are never mapped to a gameplay state.
 *  3. Identity scale tracks are dropped (lossless, ~1/3 fewer mixer bindings).
 *  4. Root motion: the horizontal drift of the hips is removed so the
 *     LocalPlayer controller stays the only thing that moves the character.
 *     Vertical bob and per-cycle sway are kept.
 */

export interface PreparedClipReport {
  name: string;
  duration: number;
  trackCount: number;
  boundTracks: number;
  droppedTracks: string[];
  /** True when all bone tracks hold the bind pose for the whole clip. */
  isStatic: boolean;
  /** Horizontal hips displacement first→last key (metres, before removal). */
  rootDrift: number;
  /** Largest bone rotation away from the bind pose at any key (degrees). */
  maxBoneRotationDeg: number;
}

export interface PreparedClips {
  clips: THREE.AnimationClip[];
  reports: PreparedClipReport[];
}

const IDENTITY_EPSILON = 1e-4;
const STATIC_ROTATION_DEG = 0.5;
const STATIC_TRANSLATION = 1e-3;

function trackNodeName(track: THREE.KeyframeTrack): string {
  return THREE.PropertyBinding.parseTrackName(track.name).nodeName;
}

function trackProperty(track: THREE.KeyframeTrack): string {
  return THREE.PropertyBinding.parseTrackName(track.name).propertyName;
}

function isIdentityScale(track: THREE.KeyframeTrack): boolean {
  return Array.prototype.every.call(track.values, (v: number) => Math.abs(v - 1) < IDENTITY_EPSILON);
}

function maxRotationFromRest(track: THREE.KeyframeTrack, rest: THREE.Quaternion): number {
  const q = new THREE.Quaternion();
  let maxDeg = 0;
  for (let i = 0; i < track.values.length; i += 4) {
    q.fromArray(track.values as unknown as number[], i);
    maxDeg = Math.max(maxDeg, THREE.MathUtils.radToDeg(q.angleTo(rest)));
  }
  return maxDeg;
}

function maxTranslationFromRest(track: THREE.KeyframeTrack, rest: THREE.Vector3): number {
  const v = new THREE.Vector3();
  let max = 0;
  for (let i = 0; i < track.values.length; i += 3) {
    v.fromArray(track.values as unknown as number[], i);
    max = Math.max(max, v.distanceTo(rest));
  }
  return max;
}

/**
 * Removes the linear horizontal trend of a hips position track so an in-place
 * cycle stays in place and a root-motion clip becomes in-place. `up` is the
 * world up axis expressed in the hips' parent space.
 * Returns the horizontal drift that was removed (in parent-space units).
 */
function removeHorizontalDrift(track: THREE.KeyframeTrack, up: THREE.Vector3): number {
  const values = track.values;
  const times = track.times;
  const count = times.length;
  if (count < 2) return 0;

  const first = new THREE.Vector3().fromArray(values as unknown as number[], 0);
  const last = new THREE.Vector3().fromArray(values as unknown as number[], (count - 1) * 3);
  const drift = last.sub(first);
  drift.addScaledVector(up, -drift.dot(up)); // horizontal component only
  const driftLength = drift.length();
  if (driftLength < 1e-6) return 0;

  const t0 = times[0];
  const span = times[count - 1] - t0;
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const k = span > 0 ? (times[i] - t0) / span : 0;
    v.fromArray(values as unknown as number[], i * 3).addScaledVector(drift, -k);
    v.toArray(values as unknown as number[], i * 3);
  }
  return driftLength;
}

/**
 * Prepares embedded clips against a skeleton. `root` must be a freshly loaded
 * (or cloned) scene still in its bind pose.
 */
export function prepareEmbeddedClips(clips: THREE.AnimationClip[], root: THREE.Object3D): PreparedClips {
  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      const b = o as THREE.Bone;
      bones.set(b.name, b);
      const sanitized = THREE.PropertyBinding.sanitizeNodeName(b.name);
      if (!bones.has(sanitized)) bones.set(sanitized, b);
      const colon = b.name.lastIndexOf(':');
      if (colon >= 0) {
        const suffix = b.name.slice(colon + 1);
        if (!bones.has(suffix)) bones.set(suffix, b);
      }
    }
  });

  // Root bone = a bone whose parent is not a bone (Mixamo: Hips).
  const rootBone = [...bones.values()].find((b) => !(b.parent as THREE.Bone | null)?.isBone) ?? null;
  const upInParent = new THREE.Vector3(0, 1, 0);
  let parentScale = 1;
  if (rootBone?.parent) {
    root.updateMatrixWorld(true);
    const parentQuat = rootBone.parent.getWorldQuaternion(new THREE.Quaternion());
    upInParent.applyQuaternion(parentQuat.invert()).normalize();
    parentScale = rootBone.parent.getWorldScale(new THREE.Vector3()).y;
  }

  const prepared: THREE.AnimationClip[] = [];
  const reports: PreparedClipReport[] = [];

  for (const source of clips) {
    const clip = source.clone();
    const dropped: string[] = [];
    let maxRotation = 0;
    let maxTranslation = 0;
    let rootDrift = 0;

    clip.tracks = clip.tracks.filter((track) => {
      const bone = bones.get(trackNodeName(track));
      if (!bone) {
        dropped.push(track.name);
        return false;
      }
      const property = trackProperty(track);
      if (property === 'scale' && isIdentityScale(track)) return false;
      if (property === 'quaternion') {
        maxRotation = Math.max(maxRotation, maxRotationFromRest(track, bone.quaternion));
      }
      if (property === 'position') {
        maxTranslation = Math.max(maxTranslation, maxTranslationFromRest(track, bone.position) * parentScale);
        if (bone === rootBone) {
          rootDrift = removeHorizontalDrift(track, upInParent) * parentScale;
        }
      }
      return true;
    });

    clip.resetDuration();
    prepared.push(clip);
    reports.push({
      name: clip.name,
      duration: clip.duration,
      trackCount: source.tracks.length,
      boundTracks: source.tracks.length - dropped.length,
      droppedTracks: dropped,
      isStatic: maxRotation < STATIC_ROTATION_DEG && maxTranslation < STATIC_TRANSLATION,
      rootDrift,
      maxBoneRotationDeg: maxRotation,
    });
  }

  return { clips: prepared, reports };
}

const UPRIGHT_CORE = /(Hips|Spine|Spine1|Spine2|Neck|Head|UpLeg|Leg|Foot|ToeBase|Toe_End)$/;

/**
 * Builds a static upright standing pose from embedded data only (no procedural bone math):
 * hips, spine, neck, head and legs hold the straight bind pose (upright posture, no chest
 * heave, feet flat), while the shoulders, arms and hands take the mean pose of `source`
 * (e.g. a walk cycle, whose average arm swing hangs naturally at the sides).
 */
export function deriveStandingPoseClip(source: THREE.AnimationClip, root: THREE.Object3D, name: string): THREE.AnimationClip {
  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) {
      const b = o as THREE.Bone;
      bones.set(b.name, b);
      const sanitized = THREE.PropertyBinding.sanitizeNodeName(b.name);
      if (!bones.has(sanitized)) bones.set(sanitized, b);
      const colon = b.name.lastIndexOf(':');
      if (colon >= 0) {
        const suffix = b.name.slice(colon + 1);
        if (!bones.has(suffix)) bones.set(suffix, b);
      }
    }
  });

  const duration = 1;
  const times = [0, duration];
  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of source.tracks) {
    const bone = bones.get(trackNodeName(track));
    if (!bone) continue;
    const property = trackProperty(track);
    const upright = UPRIGHT_CORE.test(bone.name);
    if (property === 'quaternion') {
      const q = upright ? bone.quaternion.clone() : meanQuaternion(track);
      tracks.push(new THREE.QuaternionKeyframeTrack(track.name, times, [...q.toArray(), ...q.toArray()]));
    } else if (property === 'position') {
      const p = bone.position;
      tracks.push(new THREE.VectorKeyframeTrack(track.name, times, [p.x, p.y, p.z, p.x, p.y, p.z]));
    }
  }
  return new THREE.AnimationClip(name, duration, tracks);
}

function meanQuaternion(track: THREE.KeyframeTrack): THREE.Quaternion {
  const values = track.values as unknown as number[];
  const ref = new THREE.Quaternion().fromArray(values, 0);
  const sum = new THREE.Vector4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < values.length; i += 4) {
    q.fromArray(values, i);
    const sign = q.dot(ref) < 0 ? -1 : 1; // keep samples in one hemisphere
    sum.x += q.x * sign;
    sum.y += q.y * sign;
    sum.z += q.z * sign;
    sum.w += q.w * sign;
  }
  return new THREE.Quaternion(sum.x, sum.y, sum.z, sum.w).normalize();
}
