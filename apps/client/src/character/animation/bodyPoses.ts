import * as THREE from 'three';

/**
 * Poses made in code for every humanoid character (owner, 21 Dec 2026: "build them in code"): wave, thumbs up, point,
 * sit on a chair or sofa, lie on a bed. No character ships clips for these (docs: characterAssets.ts; the old "wave"
 * played a dance). They are laid over whatever the animation mixer played this frame, bone by bone from the hips
 * outward, and faded in and out.
 *
 * Each bone is turned (the smallest rotation) so that its child joint points along a direction given in the
 * character's own frame (+Z forward, +Y up, +X the character's left), the same method as the car seats
 * (seatedPose.ts), so it works whatever the rig's local bone axes are. Lying down also tips the whole figure onto its
 * back (the `tilt` group), and sitting lowers it so the hips rest on the seat.
 */
export type BodyPose = 'wave' | 'thumbs_up' | 'point' | 'sit' | 'lie';
type V = readonly [number, number, number];
type Aim = readonly [bone: string, child: string, dir: V | ((t: number) => V)];

const SPINE_SIT: Aim[] = [['Spine', 'Spine1', [0, 1, -0.12]], ['Spine1', 'Spine2', [0, 1, -0.08]], ['Spine2', 'Neck', [0, 1, 0]], ['Neck', 'Head', [0, 1, 0.12]]];
const SPINE_FLAT: Aim[] = [['Spine', 'Spine1', [0, 1, 0]], ['Spine1', 'Spine2', [0, 1, 0]], ['Spine2', 'Neck', [0, 1, 0.04]], ['Neck', 'Head', [0, 1, 0.3]]];
/** Fingers folded into the palm, for one hand. The palm faces the body's middle; the folded fingers point back. */
const fist = (side: 'Left' | 'Right', keep: string[] = []): Aim[] => {
  const x = side === 'Left' ? -1 : 1;
  return ['Index', 'Middle', 'Ring', 'Pinky'].filter((f) => !keep.includes(f)).flatMap((f): Aim[] => [
    [`${side}Hand${f}1`, `${side}Hand${f}2`, [x * 0.9, -0.3, 0.3]],
    [`${side}Hand${f}2`, `${side}Hand${f}3`, [x * 0.2, -0.4, -1]],
  ]);
};

const POSES: Record<BodyPose, Aim[]> = {
  // upper arm out to the side, elbow bent, the forearm upright and swinging side to side
  wave: [
    ['RightArm', 'RightForeArm', [-1, 0.12, 0.2]],
    ['RightForeArm', 'RightHand', (t) => [-0.1 + 0.45 * Math.sin(t * 8), 1, 0.12]],
    ['RightHand', 'RightHandMiddle1', [-0.05, 1, 0.1]],
  ],
  // right forearm forward, fist closed, thumb up
  thumbs_up: [
    ['RightArm', 'RightForeArm', [-0.25, -0.85, 0.45]],
    ['RightForeArm', 'RightHand', [0.1, 0.6, 1]],
    ['RightHand', 'RightHandMiddle1', [0.1, 0, 1]],
    ...fist('Right'),
    ['RightHandThumb1', 'RightHandThumb2', [0, 1, 0.15]],
    ['RightHandThumb2', 'RightHandThumb3', [0, 1, 0]],
  ],
  // right arm straight out in front, index finger out, the others folded
  point: [
    ['RightArm', 'RightForeArm', [-0.12, 0.08, 1]],
    ['RightForeArm', 'RightHand', [-0.05, 0.06, 1]],
    ['RightHand', 'RightHandMiddle1', [-0.05, 0, 1]],
    ['RightHandIndex1', 'RightHandIndex2', [-0.05, 0.02, 1]],
    ['RightHandIndex2', 'RightHandIndex3', [-0.05, 0.02, 1]],
    ...fist('Right', ['Index']),
  ],
  // upright on a seat: thighs forward, shins down, hands resting on the thighs
  sit: [
    ...SPINE_SIT,
    ['LeftUpLeg', 'LeftLeg', [0.1, -0.06, 1]], ['LeftLeg', 'LeftFoot', [0.02, -1, 0.25]], ['LeftFoot', 'LeftToeBase', [0, -0.35, 1]],
    ['RightUpLeg', 'RightLeg', [-0.1, -0.06, 1]], ['RightLeg', 'RightFoot', [-0.02, -1, 0.25]], ['RightFoot', 'RightToeBase', [0, -0.35, 1]],
    ['LeftArm', 'LeftForeArm', [0.2, -1, 0.2]], ['LeftForeArm', 'LeftHand', [0.02, -0.45, 1]],
    ['RightArm', 'RightForeArm', [-0.2, -1, 0.2]], ['RightForeArm', 'RightHand', [-0.02, -0.45, 1]],
  ],
  // on the back (the tilt group lays the figure down): straight, arms by the sides, toes up, head on the pillow
  lie: [
    ...SPINE_FLAT,
    ['LeftUpLeg', 'LeftLeg', [0.06, -1, -0.04]], ['LeftLeg', 'LeftFoot', [0, -1, 0]], ['LeftFoot', 'LeftToeBase', [0.1, -0.15, 1]],
    ['RightUpLeg', 'RightLeg', [-0.06, -1, -0.04]], ['RightLeg', 'RightFoot', [0, -1, 0]], ['RightFoot', 'RightToeBase', [-0.1, -0.15, 1]],
    ['LeftArm', 'LeftForeArm', [0.22, -1, 0.05]], ['LeftForeArm', 'LeftHand', [0.12, -1, 0.15]],
    ['RightArm', 'RightForeArm', [-0.22, -1, 0.05]], ['RightForeArm', 'RightHand', [-0.12, -1, 0.15]],
  ],
};
/** Seconds to blend a pose in or out. */
const FADE = 0.45;
/** Metres the hip joint sits above the seat, and the body's half thickness when lying. */
const HIP_ABOVE_SEAT = 0.15;
const LYING_LIFT = 0.12;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _fq = new THREE.Quaternion(), _anim = new THREE.Quaternion();

/** A bone by its Mixamo name ending ("mixamorig6:Hips" loads as "mixamorig6Hips"). */
function findBone(root: THREE.Object3D, suffix: string): THREE.Bone | null {
  let m: THREE.Bone | null = null;
  root.traverse((c) => {
    if ((c as THREE.Bone).isBone && c.name.replace(/^.*:/, '').endsWith(suffix) && (!m || c.name.length < (m as THREE.Bone).name.length)) m = c as THREE.Bone;
  });
  return m;
}

/** Turn `b` (the smallest rotation) so its child joint lies along world direction `dir`, then blend by `w` from where it was. */
function aim(b: THREE.Bone, child: THREE.Object3D, dir: THREE.Vector3, w: number) {
  b.updateWorldMatrix(true, false);
  child.updateWorldMatrix(false, false);
  b.getWorldPosition(_a);
  child.getWorldPosition(_b);
  const cur = _b.sub(_a);
  if (cur.lengthSq() < 1e-12) return;
  _anim.copy(b.quaternion);
  _q.setFromUnitVectors(cur.normalize(), dir);
  b.getWorldQuaternion(_wq).premultiply(_q);
  (b.parent as THREE.Object3D).getWorldQuaternion(_pq);
  b.quaternion.copy(_pq.invert().multiply(_wq));
  if (w < 1) b.quaternion.slerpQuaternions(_anim, b.quaternion, w);
  b.updateMatrixWorld(true);
}

export class BodyPoseLayer {
  private readonly bones = new Map<string, THREE.Bone>();
  private current: BodyPose | null = null;
  private weight = 0;
  private time = 0;
  /** Hip joint height above the feet, in the tilt group's units. */
  private readonly hipsHeight: number;

  /**
   * `model`: the skinned character. `tilt`: the group directly around it whose axes are the character's (+Z forward);
   * this layer owns its rotation and position.
   */
  constructor(private readonly model: THREE.Object3D, private readonly tilt: THREE.Object3D) {
    const names = new Set<string>();
    for (const list of Object.values(POSES)) for (const [b, c] of list) { names.add(b); names.add(c); }
    names.add('Hips');
    for (const n of names) { const b = findBone(model, n); if (b) this.bones.set(n, b); }
    const hips = this.bones.get('Hips');
    tilt.updateWorldMatrix(true, true);
    this.hipsHeight = hips ? tilt.worldToLocal(hips.getWorldPosition(new THREE.Vector3())).y : 0.9;
  }

  /** True when the rig has the bones these poses need (arms, legs and spine). */
  get usable(): boolean {
    return ['Hips', 'Spine', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot'].every((n) => this.bones.has(n));
  }

  /** The pose being shown (or fading out), and how far in it is (0 to 1). */
  get state(): { pose: BodyPose | null; weight: number } {
    return { pose: this.current, weight: this.weight };
  }

  /** Call every frame after the mixer has posed the skeleton. `pose` null fades the last pose out. */
  apply(pose: BodyPose | null, delta: number) {
    if (pose && pose !== this.current) {
      // a different pose: fade the old one out first (gestures swap quickly, sit and lie start from standing)
      if (this.weight > 0.02 && this.current) pose = null;
      else { this.current = pose; this.time = 0; }
    }
    const target = pose ? 1 : 0;
    this.weight = target > this.weight ? Math.min(1, this.weight + delta / FADE) : Math.max(0, this.weight - delta / FADE);
    this.time += delta;
    const w = this.weight * this.weight * (3 - 2 * this.weight);
    const p = this.current;
    // the whole figure: lowered onto the seat, or laid on its back
    const scale = this.tilt.parent ? this.tilt.parent.getWorldScale(_s).y || 1 : 1;
    if (p === 'sit') {
      this.tilt.rotation.x = 0;
      this.tilt.position.set(0, w * (HIP_ABOVE_SEAT / scale - this.hipsHeight), 0);
    } else if (p === 'lie') {
      this.tilt.rotation.x = -Math.PI / 2 * w;
      this.tilt.position.set(0, w * (LYING_LIFT / scale), 0);
    } else {
      this.tilt.rotation.x = 0;
      this.tilt.position.set(0, 0, 0);
    }
    if (!p || w <= 0.001) {
      if (this.weight <= 0) this.current = null;
      return;
    }
    this.tilt.updateMatrixWorld(true);
    this.tilt.getWorldQuaternion(_fq);
    for (const [bn, cn, dir] of POSES[p]) {
      const b = this.bones.get(bn), c = this.bones.get(cn);
      if (!b || !c) continue;
      const v = typeof dir === 'function' ? dir(this.time) : dir;
      aim(b, c, _d.set(v[0], v[1], v[2]).normalize().applyQuaternion(_fq), w);
    }
    void this.model;
  }
}
