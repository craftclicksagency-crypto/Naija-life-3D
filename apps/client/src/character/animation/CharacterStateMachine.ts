import { AnimationState, ActionIdentifier, SeatAnchor } from '@naija-life/shared';

export interface StateMachineUpdateParams {
  delta: number;
  horizontalSpeed: number; // m/s
  isTurning: boolean;
  requestedAction?: ActionIdentifier | null;
  targetSeat?: SeatAnchor | null;
}

export interface StateMachineOutput {
  currentState: AnimationState;
  isSeated: boolean;
  movementBlocked: boolean;
  playbackRate: number;
  currentSeat: SeatAnchor | null;
}

/**
 * Robust Animation State Machine for NAIJA Life characters.
 * Handles transitions between Idle, Walk, Run, Turn, Wave, Sit Down, Seated Idle, and Stand Up.
 * Ensures movement interrupts greetings and enforces seated constraints.
 */
export class CharacterStateMachine {
  private currentState: AnimationState = 'idle';
  private actionTimer = 0;
  private currentSeat: SeatAnchor | null = null;
  private standQueued = false;

  // Timing durations for action states in seconds
  private readonly WAVE_DURATION = 3.0; // long enough to see a gesture once the view has swung round (was 2.0)
  private readonly SIT_DOWN_DURATION = 0.8;
  private readonly STAND_UP_DURATION = 0.7;

  // Speed thresholds (m/s); set per character from its locomotion config.
  private walkMinSpeed = 0.2;
  private runMinSpeed = 4.5;

  constructor(initialState: AnimationState = 'idle') {
    this.currentState = initialState;
  }

  /** Derives state thresholds from a character's walk and sprint speeds. */
  public configureLocomotion(walkSpeed: number, sprintSpeed: number) {
    this.walkMinSpeed = Math.min(0.2, walkSpeed * 0.25);
    this.runMinSpeed = (walkSpeed + sprintSpeed) / 2;
  }

  public getState(): AnimationState {
    return this.currentState;
  }

  public getIsSeated(): boolean {
    return this.currentState === 'sit_down' || this.currentState === 'seated_idle';
  }

  public getCurrentSeat(): SeatAnchor | null {
    return this.currentSeat;
  }

  public forceState(state: AnimationState) {
    this.currentState = state;
    this.actionTimer = 0;
    this.standQueued = false;
    if (state !== 'seated_idle' && state !== 'sit_down') {
      this.currentSeat = null;
    }
  }

  public update(params: StateMachineUpdateParams): StateMachineOutput {
    const { delta, horizontalSpeed, isTurning, requestedAction, targetSeat } = params;

    // 1. Handle Seated States
    if (this.currentState === 'sit_down') {
      // "Get up" pressed while still sitting or lying down is kept, and done once down (22 Dec 2026: it was dropped,
      // so the button showed but a quick tap did nothing)
      if (requestedAction === 'stand') this.standQueued = true;
      this.actionTimer += delta;
      if (this.actionTimer >= this.SIT_DOWN_DURATION) {
        this.currentState = this.standQueued ? 'stand_up' : 'seated_idle';
        this.standQueued = false;
        this.actionTimer = 0;
      }
      return {
        currentState: this.currentState,
        isSeated: true,
        movementBlocked: true,
        playbackRate: 1.0,
        currentSeat: this.currentSeat,
      };
    }

    if (this.currentState === 'seated_idle') {
      // Movement attempt or stand request triggers stand up
      if (requestedAction === 'stand' || horizontalSpeed > 0.1 || requestedAction === 'wave') {
        this.currentState = 'stand_up';
        this.actionTimer = 0;
      }
      return {
        currentState: 'seated_idle',
        isSeated: true,
        movementBlocked: true,
        playbackRate: 1.0,
        currentSeat: this.currentSeat,
      };
    }

    if (this.currentState === 'stand_up') {
      this.actionTimer += delta;
      if (this.actionTimer >= this.STAND_UP_DURATION) {
        this.currentState = 'idle';
        this.actionTimer = 0;
        this.currentSeat = null;
      }
      return {
        currentState: 'stand_up',
        isSeated: false,
        movementBlocked: true,
        playbackRate: 1.0,
        currentSeat: null,
      };
    }

    // 2. Handle Wave / Greeting Action
    if (this.currentState === 'wave') {
      // Rule: Locomotion interrupts a greeting gracefully
      if (horizontalSpeed > 0.25) {
        this.currentState = horizontalSpeed > this.runMinSpeed ? 'run' : 'walk';
        this.actionTimer = 0;
      } else {
        this.actionTimer += delta;
        if (this.actionTimer >= this.WAVE_DURATION) {
          this.currentState = 'idle';
          this.actionTimer = 0;
        }
      }
      return {
        currentState: this.currentState,
        isSeated: false,
        movementBlocked: false,
        playbackRate: 1.0,
        currentSeat: null,
      };
    }

    // 3. Check for New Actions from Standing / Locomotion
    if (requestedAction === 'sit' && targetSeat) {
      this.currentState = 'sit_down';
      this.currentSeat = targetSeat;
      this.actionTimer = 0;
      return {
        currentState: 'sit_down',
        isSeated: true,
        movementBlocked: true,
        playbackRate: 1.0,
        currentSeat: this.currentSeat,
      };
    }

    if (requestedAction === 'wave') {
      this.currentState = 'wave';
      this.actionTimer = 0;
      return {
        currentState: 'wave',
        isSeated: false,
        movementBlocked: false,
        playbackRate: 1.0,
        currentSeat: null,
      };
    }

    // 4. Locomotion & Idle Transitions (with hysteresis so running never flickers run <-> walk mid-stride)
    let nextState: AnimationState = 'idle';
    let playbackRate = 1.0;

    const runThreshold = this.currentState === 'run' ? this.runMinSpeed * 0.72 : this.runMinSpeed;
    const walkThreshold = this.currentState === 'walk' || this.currentState === 'run' ? this.walkMinSpeed * 0.55 : this.walkMinSpeed;

    // Playback speed is stride-matched by the character animator; this rate is only a hint.
    if (horizontalSpeed > runThreshold) {
      nextState = 'run';
      playbackRate = horizontalSpeed / this.runMinSpeed;
    } else if (horizontalSpeed > walkThreshold) {
      nextState = 'walk';
      playbackRate = horizontalSpeed / this.runMinSpeed;
    } else if (isTurning) {
      nextState = 'turn';
      playbackRate = 1.0;
    } else {
      nextState = 'idle';
      playbackRate = 1.0;
    }

    this.currentState = nextState;

    return {
      currentState: this.currentState,
      isSeated: false,
      movementBlocked: false,
      playbackRate,
      currentSeat: null,
    };
  }
}
