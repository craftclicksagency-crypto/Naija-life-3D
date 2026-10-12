import * as THREE from 'three';

export interface ProceduralAnimationClips {
  idle: THREE.AnimationClip;
  walk: THREE.AnimationClip;
  run: THREE.AnimationClip;
}

/**
 * Finds a bone by canonical humanoid name suffix (e.g., 'Hips', 'LeftUpLeg', 'Spine1').
 * Falls back to broader substring matching for rig-specific naming conventions.
 */
function findBoneBySuffix(root: THREE.Object3D, suffix: string): THREE.Bone | null {
  let match: THREE.Bone | null = null;
  root.traverse((c) => {
    if ((c as THREE.Bone).isBone) {
      const cleanName = c.name.replace(/^.*:/, '');
      if (
        cleanName === suffix ||
        cleanName.toLowerCase() === suffix.toLowerCase() ||
        c.name.endsWith(suffix)
      ) {
        if (!match || c.name.length < match.name.length) {
          match = c as THREE.Bone;
        }
      }
    }
  });
  return match;
}

/**
 * Generates procedural Idle, Walk, and Run skeletal AnimationClips for a humanoid biped rig.
 *
 * KEY DESIGN: Most rigged characters use a T-pose as their bind/rest pose, meaning
 * upper arms are at ~90 degrees to the torso (pointing out sideways). All arm animations
 * must first rotate LeftArm around local +Z and RightArm around local -Z to bring the
 * arms down to the sides BEFORE applying any locomotion swing/pump deltas.
 *
 * ARM_ADDUCT = 1.35 rad (~77 degrees) is applied as a base offset to both arms.
 */
export function generateHumanProceduralClips(root: THREE.Object3D): THREE.AnimationClip[] {
  const bones = {
    hips: findBoneBySuffix(root, 'Hips'),
    spine: findBoneBySuffix(root, 'Spine'),
    spine1: findBoneBySuffix(root, 'Spine1'),
    spine2: findBoneBySuffix(root, 'Spine2'),
    neck: findBoneBySuffix(root, 'Neck'),
    head: findBoneBySuffix(root, 'Head'),
    leftShoulder: findBoneBySuffix(root, 'LeftShoulder'),
    leftArm: findBoneBySuffix(root, 'LeftArm'),
    leftForeArm: findBoneBySuffix(root, 'LeftForeArm'),
    leftHand: findBoneBySuffix(root, 'LeftHand'),
    rightShoulder: findBoneBySuffix(root, 'RightShoulder'),
    rightArm: findBoneBySuffix(root, 'RightArm'),
    rightForeArm: findBoneBySuffix(root, 'RightForeArm'),
    rightHand: findBoneBySuffix(root, 'RightHand'),
    leftUpLeg: findBoneBySuffix(root, 'LeftUpLeg'),
    leftLeg: findBoneBySuffix(root, 'LeftLeg'),
    leftFoot: findBoneBySuffix(root, 'LeftFoot'),
    rightUpLeg: findBoneBySuffix(root, 'RightUpLeg'),
    rightLeg: findBoneBySuffix(root, 'RightLeg'),
    rightFoot: findBoneBySuffix(root, 'RightFoot'),
  };

  if (!bones.hips) {
    console.warn('[ProceduralAnimation] Hips bone not found on model; skipping procedural clips.');
    return [];
  }

  // Log discovered bone names
  console.info(
    '[ProceduralAnimation] Bone map:',
    Object.fromEntries(Object.entries(bones).map(([k, b]) => [k, b?.name ?? '(missing)']))
  );

  // Cache rest quaternions and rest positions
  const restQ: Record<string, THREE.Quaternion> = {};
  const restPos: Record<string, THREE.Vector3> = {};
  for (const [key, bone] of Object.entries(bones)) {
    if (bone) {
      restQ[key] = bone.quaternion.clone();
      restPos[key] = bone.position.clone();
    }
  }

  const FPS = 30;

  // Amount to lower arms from T-pose bind (~77 deg). Mixamo/standard rigs use ~90 deg T-pose.
  // 1.35 rad gives a natural relaxed hang with slight forward inclination.
  const ARM_ADDUCT = 1.35;

  /**
   * Compose a quaternion that:
   * 1. Starts from the arm's rest quaternion
   * 2. Adducts (lowers) the arm from T-pose via Z-axis rotation
   * 3. Applies optional X (fore-aft swing) and Y (axial twist) deltas
   */
  const armQ = (
    boneKey: string,
    isLeft: boolean,
    adductAngle: number,
    xDelta = 0,
    yDelta = 0
  ): THREE.Quaternion => {
    const rest = restQ[boneKey] ?? new THREE.Quaternion();
    const adduct = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      isLeft ? -adductAngle : adductAngle
    );
    const swing = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), xDelta);
    const twist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yDelta);
    return rest.clone().multiply(adduct).multiply(swing).multiply(twist);
  };

  /**
   * Compose a forearm quaternion with a Y-axis elbow bend applied on top of rest.
   */
  const foreArmQ = (boneKey: string, isLeft: boolean, yBend = 0): THREE.Quaternion => {
    const rest = restQ[boneKey] ?? new THREE.Quaternion();
    const bend = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      isLeft ? yBend : -yBend
    );
    return rest.clone().multiply(bend);
  };

  // -------------------------------------------------------------
  // 1. IDLE CLIP (Subtle breathing, relaxed posture, 2.8s loop)
  // -------------------------------------------------------------
  const idleDuration = 2.8;
  const idleFrames = Math.round(idleDuration * FPS) + 1;
  const idleTimes = new Float32Array(idleFrames);
  for (let i = 0; i < idleFrames; i++) idleTimes[i] = i / FPS;

  const idleTracks: THREE.KeyframeTrack[] = [];

  // Hips subtle vertical breathing float
  if (bones.hips && restPos.hips) {
    const hipPosVals = new Float32Array(idleFrames * 3);
    for (let i = 0; i < idleFrames; i++) {
      const phi = (idleTimes[i] / idleDuration) * 2 * Math.PI;
      hipPosVals[i * 3 + 0] = restPos.hips.x;
      hipPosVals[i * 3 + 1] = restPos.hips.y + Math.sin(phi) * 0.006;
      hipPosVals[i * 3 + 2] = restPos.hips.z;
    }
    idleTracks.push(new THREE.VectorKeyframeTrack(`${bones.hips.name}.position`, idleTimes, hipPosVals));
  }

  // Spine / Spine1 breathing expansion
  const addBreathingTrack = (bone: THREE.Bone | null, boneKey: string, pitchAmp: number) => {
    if (!bone || !restQ[boneKey]) return;
    const qVals = new Float32Array(idleFrames * 4);
    for (let i = 0; i < idleFrames; i++) {
      const phi = (idleTimes[i] / idleDuration) * 2 * Math.PI;
      const deltaQ = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        Math.sin(phi) * pitchAmp
      );
      const q = restQ[boneKey].clone().multiply(deltaQ);
      qVals[i * 4 + 0] = q.x;
      qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z;
      qVals[i * 4 + 3] = q.w;
    }
    idleTracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, idleTimes, qVals));
  };

  addBreathingTrack(bones.spine1, 'spine1', 0.024);
  addBreathingTrack(bones.spine2, 'spine2', 0.018);
  addBreathingTrack(bones.neck, 'neck', -0.012);

  // Arms at sides — adducted from T-pose + subtle idle sway
  if (bones.leftArm && restQ.leftArm) {
    const qVals = new Float32Array(idleFrames * 4);
    for (let i = 0; i < idleFrames; i++) {
      const phi = (idleTimes[i] / idleDuration) * 2 * Math.PI;
      const q = armQ('leftArm', true, ARM_ADDUCT, 0.05 + Math.sin(phi) * 0.015, 0);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    idleTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.leftArm.name}.quaternion`, idleTimes, qVals));
  }
  if (bones.rightArm && restQ.rightArm) {
    const qVals = new Float32Array(idleFrames * 4);
    for (let i = 0; i < idleFrames; i++) {
      const phi = (idleTimes[i] / idleDuration) * 2 * Math.PI;
      const q = armQ('rightArm', false, ARM_ADDUCT, 0.05 - Math.sin(phi) * 0.015, 0);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    idleTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.rightArm.name}.quaternion`, idleTimes, qVals));
  }
  // Forearms: slightly bent at rest
  if (bones.leftForeArm && restQ.leftForeArm) {
    const qVals = new Float32Array(idleFrames * 4);
    for (let i = 0; i < idleFrames; i++) {
      const q = foreArmQ('leftForeArm', true, 0.08);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    idleTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.leftForeArm.name}.quaternion`, idleTimes, qVals));
  }
  if (bones.rightForeArm && restQ.rightForeArm) {
    const qVals = new Float32Array(idleFrames * 4);
    for (let i = 0; i < idleFrames; i++) {
      const q = foreArmQ('rightForeArm', false, 0.08);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    idleTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.rightForeArm.name}.quaternion`, idleTimes, qVals));
  }

  const idleClip = new THREE.AnimationClip('idle', idleDuration, idleTracks);

  // -------------------------------------------------------------
  // 2. WALK CLIP (Alternating steps, bent knees, opposing arm swing, 1.0s loop)
  // -------------------------------------------------------------
  const walkDuration = 1.0;
  const walkFrames = Math.round(walkDuration * FPS) + 1;
  const walkTimes = new Float32Array(walkFrames);
  for (let i = 0; i < walkFrames; i++) walkTimes[i] = i / FPS;

  const walkTracks: THREE.KeyframeTrack[] = [];

  // Hips: 2x frequency vertical bob + pelvic yaw
  if (bones.hips && restPos.hips && restQ.hips) {
    const hipPosVals = new Float32Array(walkFrames * 3);
    const hipQVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI;
      // Bob down twice per stride cycle
      hipPosVals[i * 3 + 0] = restPos.hips.x;
      hipPosVals[i * 3 + 1] = restPos.hips.y - Math.abs(Math.sin(phi)) * 0.024;
      hipPosVals[i * 3 + 2] = restPos.hips.z;

      // Pelvic twist around Y
      const yawDelta = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.sin(phi) * 0.04
      );
      const q = restQ.hips.clone().multiply(yawDelta);
      hipQVals[i * 4 + 0] = q.x;
      hipQVals[i * 4 + 1] = q.y;
      hipQVals[i * 4 + 2] = q.z;
      hipQVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.VectorKeyframeTrack(`${bones.hips.name}.position`, walkTimes, hipPosVals));
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.hips.name}.quaternion`, walkTimes, hipQVals));
  }

  // Spine: Counter-rotation to pelvic yaw
  if (bones.spine && restQ.spine) {
    const spineQVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI;
      const counterYaw = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -Math.sin(phi) * 0.03
      );
      const q = restQ.spine.clone().multiply(counterYaw);
      spineQVals[i * 4 + 0] = q.x;
      spineQVals[i * 4 + 1] = q.y;
      spineQVals[i * 4 + 2] = q.z;
      spineQVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.spine.name}.quaternion`, walkTimes, spineQVals));
  }

  // Legs: Thigh pitch around local X axis
  const addThighTrack = (
    bone: THREE.Bone | null,
    boneKey: string,
    phaseOffset: number,
    amplitude: number
  ) => {
    if (!bone || !restQ[boneKey]) return;
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI + phaseOffset;
      // Local X: negative swings thigh forward, positive swings backward
      const pitchAngle = Math.sin(phi) * amplitude;
      const deltaQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchAngle);
      const q = restQ[boneKey].clone().multiply(deltaQ);
      qVals[i * 4 + 0] = q.x;
      qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z;
      qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, walkTimes, qVals));
  };

  addThighTrack(bones.leftUpLeg, 'leftUpLeg', 0, 0.44);
  addThighTrack(bones.rightUpLeg, 'rightUpLeg', Math.PI, 0.44);

  // Knees: Flexion around local X axis (only bends backward, clamp >= 0)
  const addKneeTrack = (
    bone: THREE.Bone | null,
    boneKey: string,
    phaseOffset: number,
    amplitude: number
  ) => {
    if (!bone || !restQ[boneKey]) return;
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI + phaseOffset;
      // Knee flexes backward when thigh swings forward/recovers
      const kneeAngle = Math.max(0, -Math.sin(phi - 0.5)) * amplitude;
      const deltaQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), kneeAngle);
      const q = restQ[boneKey].clone().multiply(deltaQ);
      qVals[i * 4 + 0] = q.x;
      qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z;
      qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, walkTimes, qVals));
  };

  addKneeTrack(bones.leftLeg, 'leftLeg', 0, 0.55);
  addKneeTrack(bones.rightLeg, 'rightLeg', Math.PI, 0.55);

  // Feet: Ankle articulation for heel-strike and toe push-off
  const addAnkleTrack = (bone: THREE.Bone | null, boneKey: string, phaseOffset: number) => {
    if (!bone || !restQ[boneKey]) return;
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI + phaseOffset;
      const ankleAngle = -Math.sin(phi) * 0.16;
      const deltaQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ankleAngle);
      const q = restQ[boneKey].clone().multiply(deltaQ);
      qVals[i * 4 + 0] = q.x;
      qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z;
      qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, walkTimes, qVals));
  };

  addAnkleTrack(bones.leftFoot, 'leftFoot', 0);
  addAnkleTrack(bones.rightFoot, 'rightFoot', Math.PI);

  // Arms: Adducted from T-pose + opposing fore-aft swing (X-axis)
  if (bones.leftArm && restQ.leftArm) {
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI + Math.PI;
      const q = armQ('leftArm', true, ARM_ADDUCT, Math.sin(phi) * 0.38, 0);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.leftArm.name}.quaternion`, walkTimes, qVals));
  }
  if (bones.rightArm && restQ.rightArm) {
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI;
      const q = armQ('rightArm', false, ARM_ADDUCT, Math.sin(phi) * 0.38, 0);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.rightArm.name}.quaternion`, walkTimes, qVals));
  }
  // Forearms: slight natural elbow bend during walk
  if (bones.leftForeArm && restQ.leftForeArm) {
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI;
      const q = foreArmQ('leftForeArm', true, 0.2 + Math.abs(Math.sin(phi)) * 0.12);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.leftForeArm.name}.quaternion`, walkTimes, qVals));
  }
  if (bones.rightForeArm && restQ.rightForeArm) {
    const qVals = new Float32Array(walkFrames * 4);
    for (let i = 0; i < walkFrames; i++) {
      const phi = (walkTimes[i] / walkDuration) * 2 * Math.PI;
      const q = foreArmQ('rightForeArm', false, 0.2 + Math.abs(Math.sin(phi)) * 0.12);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    walkTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.rightForeArm.name}.quaternion`, walkTimes, qVals));
  }

  const walkClip = new THREE.AnimationClip('walk', walkDuration, walkTracks);

  // -------------------------------------------------------------
  // 3. RUN CLIP (Faster cadence, larger strides, forward torso lean, bent elbows, 0.65s loop)
  // -------------------------------------------------------------
  const runDuration = 0.65;
  const runFrames = Math.round(runDuration * FPS) + 1;
  const runTimes = new Float32Array(runFrames);
  for (let i = 0; i < runFrames; i++) runTimes[i] = i / FPS;

  const runTracks: THREE.KeyframeTrack[] = [];

  // Hips: Vertical dynamic running bounce
  if (bones.hips && restPos.hips && restQ.hips) {
    const hipPosVals = new Float32Array(runFrames * 3);
    const hipQVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI;
      hipPosVals[i * 3 + 0] = restPos.hips.x;
      hipPosVals[i * 3 + 1] = restPos.hips.y - Math.abs(Math.sin(phi)) * 0.045;
      hipPosVals[i * 3 + 2] = restPos.hips.z;

      const yawDelta = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.sin(phi) * 0.065
      );
      const q = restQ.hips.clone().multiply(yawDelta);
      hipQVals[i * 4 + 0] = q.x;
      hipQVals[i * 4 + 1] = q.y;
      hipQVals[i * 4 + 2] = q.z;
      hipQVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.VectorKeyframeTrack(`${bones.hips.name}.position`, runTimes, hipPosVals));
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.hips.name}.quaternion`, runTimes, hipQVals));
  }

  // Spine: Athletic forward lean (pitch on local X)
  if (bones.spine && restQ.spine) {
    const spineQVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const leanQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.16);
      const q = restQ.spine.clone().multiply(leanQ);
      spineQVals[i * 4 + 0] = q.x;
      spineQVals[i * 4 + 1] = q.y;
      spineQVals[i * 4 + 2] = q.z;
      spineQVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.spine.name}.quaternion`, runTimes, spineQVals));
  }

  // Legs: Larger running stride
  const addRunThighTrack = (
    bone: THREE.Bone | null,
    boneKey: string,
    phaseOffset: number
  ) => {
    if (!bone || !restQ[boneKey]) return;
    const qVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI + phaseOffset;
      const pitchAngle = Math.sin(phi) * 0.75;
      const deltaQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchAngle);
      const q = restQ[boneKey].clone().multiply(deltaQ);
      qVals[i * 4 + 0] = q.x;
      qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z;
      qVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, runTimes, qVals));
  };

  addRunThighTrack(bones.leftUpLeg, 'leftUpLeg', 0);
  addRunThighTrack(bones.rightUpLeg, 'rightUpLeg', Math.PI);

  // Knees: High-kick running knee flexion
  const addRunKneeTrack = (
    bone: THREE.Bone | null,
    boneKey: string,
    phaseOffset: number
  ) => {
    if (!bone || !restQ[boneKey]) return;
    const qVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI + phaseOffset;
      const kneeAngle = Math.max(0, -Math.sin(phi - 0.4)) * 0.98;
      const deltaQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), kneeAngle);
      const q = restQ[boneKey].clone().multiply(deltaQ);
      qVals[i * 4 + 0] = q.x;
      qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z;
      qVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, runTimes, qVals));
  };

  addRunKneeTrack(bones.leftLeg, 'leftLeg', 0);
  addRunKneeTrack(bones.rightLeg, 'rightLeg', Math.PI);

  // Arms: Adducted + high-energy fore-aft pump (X-axis)
  if (bones.leftArm && restQ.leftArm) {
    const qVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI + Math.PI;
      const q = armQ('leftArm', true, ARM_ADDUCT, Math.sin(phi) * 0.68, 0);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.leftArm.name}.quaternion`, runTimes, qVals));
  }
  if (bones.rightArm && restQ.rightArm) {
    const qVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI;
      const q = armQ('rightArm', false, ARM_ADDUCT, Math.sin(phi) * 0.68, 0);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.rightArm.name}.quaternion`, runTimes, qVals));
  }
  // Forearms: Running bent elbows (~75-90 deg)
  if (bones.leftForeArm && restQ.leftForeArm) {
    const qVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI;
      const q = foreArmQ('leftForeArm', true, 0.78 + Math.abs(Math.sin(phi)) * 0.22);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.leftForeArm.name}.quaternion`, runTimes, qVals));
  }
  if (bones.rightForeArm && restQ.rightForeArm) {
    const qVals = new Float32Array(runFrames * 4);
    for (let i = 0; i < runFrames; i++) {
      const phi = (runTimes[i] / runDuration) * 2 * Math.PI;
      const q = foreArmQ('rightForeArm', false, 0.78 + Math.abs(Math.sin(phi)) * 0.22);
      qVals[i * 4 + 0] = q.x; qVals[i * 4 + 1] = q.y;
      qVals[i * 4 + 2] = q.z; qVals[i * 4 + 3] = q.w;
    }
    runTracks.push(new THREE.QuaternionKeyframeTrack(`${bones.rightForeArm.name}.quaternion`, runTimes, qVals));
  }

  const runClip = new THREE.AnimationClip('run', runDuration, runTracks);

  return [idleClip, walkClip, runClip];
}
