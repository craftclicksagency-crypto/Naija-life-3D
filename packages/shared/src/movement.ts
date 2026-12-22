/**
 * Shared Movement Contracts for NAIJA Life
 * Standardised coordinate format and frame-rate-independent movement inputs.
 */

export interface Vector3D {
  x: number;
  y: number;
  z: number;
}

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'turn'
  | 'wave'
  | 'dance'
  | 'spray_cash'
  | 'sit_down'
  | 'seated_idle'
  | 'stand_up'
  | 'action';

export type ActionIdentifier = 'wave' | 'sit' | 'stand' | 'interact';

export interface CharacterActionState {
  currentAction: ActionIdentifier | null;
  isSeated: boolean;
  seatId?: string;
  actionProgress: number;
  timestamp: number;
}

export interface SeatAnchor {
  id: string;
  position: Vector3D;
  rotationY: number;
  label: string;
  isOccupied?: boolean;
}

export interface MovementInput {
  /** Normalised horizontal movement vector (-1 to 1) */
  moveX: number;
  /** Normalised forward/backward movement vector (-1 to 1, positive is forward) */
  moveZ: number;
  /** Whether running/sprint modifier is active */
  isRunning: boolean;
  /** Contextual action button pressed */
  actionRequested?: boolean;
  /** One-shot jump request. Kept separate from contextual actions so Space is predictable. */
  jumpRequested?: boolean;
  /** Explicit action gesture requested (e.g. 'wave', 'sit', 'stand') */
  requestedAction?: ActionIdentifier;
  /** Incremental client sequence number for input reconciliation */
  sequence: number;
  /** Client-side timestamp in milliseconds */
  timestamp: number;
}

export interface PlayerTransform {
  position: Vector3D;
  /** Facing angle around Y axis in radians */
  rotationY: number;
  velocity: Vector3D;
  isGrounded: boolean;
  animation: AnimationState;
  /** Optional seated or action state for replication */
  actionState?: CharacterActionState;
}

export interface CameraState {
  yaw: number;
  pitch: number;
  distance: number;
}

