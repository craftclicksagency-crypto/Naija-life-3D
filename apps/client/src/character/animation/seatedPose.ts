import * as THREE from 'three';

/**
 * A seated pose for the humanoid rig (the citizen character has no sitting clip: docs/character-9ja-clip-audit.md).
 * The pose is set directly on the skeleton, from the hips outward. Torso and neck: each bone is turned (the
 * smallest rotation) to point from its joint to its child joint along a target direction in the character's
 * frame (+Z forward, +Y up, +X the character's left), which works whatever the rig's local bone axes are.
 * Limbs: two-bone inverse kinematics to targets in the car (the hands to points on the measured steering-wheel
 * rim, which turn with it; the feet to the floor in front of the seat), with the elbows down and out and the
 * knees up, so nothing reaches through the dashboard or the floor. A static pose, not an animation clip; only a
 * driver's arms follow the wheel (four bones a frame, only while it turns).
 */
export type SeatRole = 'driver' | 'passenger';
type V = [number, number, number];

const SPINE: [string, string, V][] = [
  // reclined about 10° against the seat back, the head upright
  ['Spine', 'Spine1', [0, 1, -0.2]], ['Spine1', 'Spine2', [0, 1, -0.16]], ['Spine2', 'Neck', [0, 1, -0.1]], ['Neck', 'Head', [0, 1, 0.14]],
];
const MOTORCYCLE_SPINE: typeof SPINE = [
  ['Spine', 'Spine1', [0, 1, 0.30]], ['Spine1', 'Spine2', [0, 1, 0.35]],
  ['Spine2', 'Neck', [0, 1, 0.32]], ['Neck', 'Head', [0, 1, 0.05]],
];
const SINGLE_BONE_MOTORCYCLE_SPINE: typeof SPINE = [['Spine', 'Head', [0, 1, 0.37]]];
const LIMBS = { leftArm: ['LeftArm', 'LeftForeArm', 'LeftHand'], rightArm: ['RightArm', 'RightForeArm', 'RightHand'], leftLeg: ['LeftUpLeg', 'LeftLeg', 'LeftFoot'], rightLeg: ['RightUpLeg', 'RightLeg', 'RightFoot'] } as const;
const NAMES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'HeadTop_End', 'LeftToeBase', 'RightToeBase', ...Object.values(LIMBS).flat()];

/** Limb targets and bend directions, in the car's local frame (the figure's parent). */
export interface SeatTargets {
  leftHand: THREE.Vector3; rightHand: THREE.Vector3;
  leftFoot: THREE.Vector3; rightFoot: THREE.Vector3;
}

/** A bone by its Mixamo name ending ("mixamorig6:Hips" loads as "mixamorig6Hips": three.js drops the colon). */
const findBone = (root: THREE.Object3D, suffix: string): THREE.Bone | null => {
  let m: THREE.Bone | null = null;
  root.traverse((c) => { if ((c as THREE.Bone).isBone && c.name.replace(/^.*:/, '').endsWith(suffix) && (!m || c.name.length < m.name.length)) m = c as THREE.Bone; });
  return m;
};

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Vector3(), _t = new THREE.Vector3();
const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion();
const _m = new THREE.Matrix3();

/** Turn `b` (the smallest rotation) so its child joint lies along world direction `dir`. */
function aimWorld(b: THREE.Bone, child: THREE.Object3D, dir: THREE.Vector3) {
  b.updateWorldMatrix(true, false);
  child.updateWorldMatrix(false, false);
  b.getWorldPosition(_a); child.getWorldPosition(_b);
  const cur = _b.sub(_a);
  if (cur.lengthSq() < 1e-10 || dir.lengthSq() < 1e-10) return;
  _q.setFromUnitVectors(cur.normalize(), _c.copy(dir).normalize());
  b.getWorldQuaternion(_wq);
  _wq.premultiply(_q);
  (b.parent as THREE.Object3D).getWorldQuaternion(_pq);
  b.quaternion.copy(_pq.invert().multiply(_wq));
  b.updateMatrixWorld(true);
}

export interface SeatedRig {
  /** Seat the figure: torso, then the limbs to their targets (car-local; `car` is the figure's parent frame). */
  pose(role: SeatRole, targets: SeatTargets, car: THREE.Object3D): void;
  /** Re-solve only the arms (a driver turning the wheel). */
  arms(targets: Pick<SeatTargets, 'leftHand' | 'rightHand'>, car: THREE.Object3D): void;
  bones: Map<string, THREE.Bone>;
}

/** Prepare a rig (an already cloned, skinned character) for seated poses. `frame` is the object whose axes are the character's (+Z forward). */
export function seatedRig(model: THREE.Object3D, frame: THREE.Object3D, motorcycle = false): SeatedRig {
  const bones = new Map<string, THREE.Bone>();
  for (const n of NAMES) { const x = findBone(model, n); if (x) bones.set(n, x); }
  const motorcycleSpine = bones.has('Spine1') ? MOTORCYCLE_SPINE : SINGLE_BONE_MOTORCYCLE_SPINE;
  const spine = motorcycle ? motorcycleSpine : SPINE;
  const rest = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of bones.values()) rest.set(b, b.quaternion.clone());
  const len = (a: string, b: string) => { const p = bones.get(a), q = bones.get(b); if (!p || !q) return 0; p.getWorldPosition(_a); q.getWorldPosition(_b); return _a.distanceTo(_b); };
  frame.updateMatrixWorld(true);
  const L = Object.fromEntries(Object.entries(LIMBS).map(([k, [a, b, c]]) => [k, [len(a, b), len(b, c)]])) as Record<keyof typeof LIMBS, [number, number]>;

  /** Two-bone IK: root, mid and end bones; target and pole (world). */
  const solve = (limb: keyof typeof LIMBS, target: THREE.Vector3, pole: THREE.Vector3) => {
    const [ra, rb, rc] = LIMBS[limb];
    const root = bones.get(ra), mid = bones.get(rb), end = bones.get(rc);
    if (!root || !mid || !end) return;
    const [a, b] = L[limb];
    root.updateWorldMatrix(true, false);
    const S = root.getWorldPosition(_p);
    _u.copy(target).sub(S);
    const d = Math.min(_u.length(), a + b - 1e-3);
    if (d < 1e-4) return;
    _u.normalize();
    // elbow / knee: in the plane of the reach and the pole, at the triangle's apex
    const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
    _e.copy(pole).addScaledVector(_u, -pole.dot(_u));
    if (_e.lengthSq() < 1e-8) _e.set(0, -1, 0);
    _e.normalize().multiplyScalar(h).addScaledVector(_u, x).add(S); // the joint, world
    aimWorld(root, mid, _t.copy(_e).sub(S));
    mid.getWorldPosition(_a);
    aimWorld(mid, end, _t.copy(target).sub(_a));
  };
  const toWorld = (v: THREE.Vector3, car: THREE.Object3D, out: THREE.Vector3) => out.copy(v).applyMatrix4(car.matrixWorld);
  const dirWorld = (x: number, y: number, z: number, car: THREE.Object3D, out: THREE.Vector3) => out.set(x, y, z).applyMatrix3(_m.setFromMatrix4(car.matrixWorld)).normalize();
  const tw = new THREE.Vector3(), pw = new THREE.Vector3();
  const armPoles = { left: [0.35, -1, -0.25], right: [-0.35, -1, -0.25] } as const;
  const doArms = (t: Pick<SeatTargets, 'leftHand' | 'rightHand'>, car: THREE.Object3D) => {
    solve('leftArm', toWorld(t.leftHand, car, tw), dirWorld(...armPoles.left, car, pw));
    solve('rightArm', toWorld(t.rightHand, car, tw), dirWorld(...armPoles.right, car, pw));
  };
  const armBase = new Map<THREE.Bone, THREE.Quaternion>();
  return {
    bones,
    pose(role, t, car) {
      for (const [b, q] of rest) b.quaternion.copy(q);
      car.updateMatrixWorld(true);
      frame.getWorldQuaternion(_rq);
      for (const [b, c, d] of spine) { const bb = bones.get(b), cc = bones.get(c); if (bb && cc) aimWorld(bb, cc, _t.set(...d).applyQuaternion(_rq)); }
      // knees up and a little out, toes forward
      solve('leftLeg', toWorld(t.leftFoot, car, tw), dirWorld(0.25, 1, 0.6, car, pw));
      solve('rightLeg', toWorld(t.rightFoot, car, tw), dirWorld(-0.25, 1, 0.6, car, pw));
      for (const side of ['Left', 'Right']) { const f = bones.get(`${side}Foot`), toe = bones.get(`${side}ToeBase`); if (f && toe) aimWorld(f, toe, dirWorld(0, -0.35, 1, car, _t)); }
      doArms(t, car);
      armBase.clear();
      for (const n of [...LIMBS.leftArm.slice(0, 2), ...LIMBS.rightArm.slice(0, 2)]) { const b = bones.get(n); if (b) armBase.set(b, b.quaternion.clone()); }
      void role;
    },
    arms(t, car) {
      for (const [b, q] of armBase) b.quaternion.copy(q);
      car.updateMatrixWorld(true);
      doArms(t, car);
    },
  };
}
