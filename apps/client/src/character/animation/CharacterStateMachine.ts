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
 * Robust Animation State Machine for Naija Life 3D characters.
 * Handles transitions between Idle, Walk, Run, Turn, Wave, Sit Down, Seated Idle, and Stand Up.
 * Ensures movement interrupts greetings and enforces seated constraints.
 */
export class CharacterStateMachine {
  private currentState: AnimationState = 'idle';
  private actionTimer = 0;
  private currentSeat: SeatAnchor | null = null;

  // Timing durations for action states in seconds
  private readonly WAVE_DURATION = 2.0;
  private readonly SIT_DOWN_DURATION = 0.8;
  private readonly STAND_UP_DURATION = 0.7;

  constructor(initialState: AnimationState = 'idle') {
    this.currentState = initialState;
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
    if (state !== 'seated_idle' && state !== 'sit_down') {
      this.currentSeat = null;
    }
  }

  public update(params: StateMachineUpdateParams): StateMachineOutput {
    const { delta, horizontalSpeed, isTurning, requestedAction, targetSeat } = params;

    // 1. Handle Seated States
    if (this.currentState === 'sit_down') {
      this.actionTimer += delta;
      if (this.actionTimer >= this.SIT_DOWN_DURATION) {
        this.currentState = 'seated_idle';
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
        this.currentState = horizontalSpeed > 4.5 ? 'run' : 'walk';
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

    // 4. Locomotion & Idle Transitions
    let nextState: AnimationState = 'idle';
    let playbackRate = 1.0;

    if (horizontalSpeed > 4.5) {
      nextState = 'run';
      // Match animation speed to movement speed within sensible limits (0.8x to 1.35x)
      playbackRate = Math.min(1.35, Math.max(0.8, horizontalSpeed / 7.5));
    } else if (horizontalSpeed > 0.2) {
      nextState = 'walk';
      // Scaled naturally for walk speed
      playbackRate = Math.min(1.3, Math.max(0.75, horizontalSpeed / 3.8));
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
