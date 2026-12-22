import type { MovementInput, ActionIdentifier } from '@naija-life/shared';

export class InputManager {
  // Keyboard state
  private keys: Record<string, boolean> = {};

  // Virtual Joystick state (-1 to 1)
  public joystickVector = { x: 0, y: 0 };
  public isTouchActive = false;
  /** On-screen steering (-1 left to 1 right) and pedals while driving (steeringWheel.ts, ui/DrivingControls.tsx). */
  public wheel = { steer: 0, gas: false, brake: false };
  /** Counts clearAllInputs(), so a finger still on the stick knows its push was dropped (touchStick.ts). */
  public clears = 0;

  // Touch Camera drag delta (consumed each frame)
  public cameraTouchDelta = { x: 0, y: 0 };

  // Mouse Camera drag delta
  public cameraMouseDelta = { x: 0, y: 0 };
  public isMouseDown = false;
  public zoomDelta = 0;

  // Modifiers
  public isRunToggled = false;
  public isActionPressed = false;
  public requestedAction?: ActionIdentifier;
  public resetRequested = false;


  private sequence = 0;
  private listenersAttached = false;

  public init() {
    if (this.listenersAttached) return;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('wheel', this.handleWheel, { passive: false });

    // Prevent default context menu on long press
    window.addEventListener('contextmenu', this.preventContextMenu);

    this.listenersAttached = true;
  }

  public destroy() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.preventContextMenu);
    this.listenersAttached = false;
  }

  private preventContextMenu = (e: MouseEvent) => {
    // Only prevent on canvas or game controls
    const target = e.target as HTMLElement;
    if (target.closest('.webgl-container') || target.closest('.mobile-controls-overlay')) {
      e.preventDefault();
    }
  };

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!target) return false;
    const el = target as HTMLElement;
    const tagName = el.tagName?.toLowerCase();
    return tagName === 'input' || tagName === 'textarea' || el.isContentEditable;
  }

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.isTypingTarget(e.target)) return;

    const key = e.key.toLowerCase();
    this.keys[key] = true;

    if (key === 'r') {
      this.resetRequested = true;
    }

    if (key === 'e' || key === ' ') {
      this.isActionPressed = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    if (this.isTypingTarget(e.target)) return;

    const key = e.key.toLowerCase();
    this.keys[key] = false;

    if (key === 'e' || key === ' ') {
      this.isActionPressed = false;
    }
  };

  private handleBlur = () => {
    this.clearAllInputs();
  };

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.clearAllInputs();
    }
  };

  public clearAllInputs() {
    this.clears++;
    this.keys = {};
    this.joystickVector = { x: 0, y: 0 };
    this.isTouchActive = false;
    this.wheel = { steer: 0, gas: false, brake: false };
    this.cameraTouchDelta = { x: 0, y: 0 };
    this.cameraMouseDelta = { x: 0, y: 0 };
    this.isMouseDown = false;
    this.isActionPressed = false;
    this.requestedAction = undefined;
  }

  public triggerAction(action: ActionIdentifier) {
    this.requestedAction = action;
  }

  private handleMouseDown = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    // Only track drag if starting on canvas or direct container, not UI buttons
    if (target.closest('.webgl-container') || target.classList.contains('mobile-camera-zone')) {
      this.isMouseDown = true;
    }
  };

  private handleMouseUp = () => {
    this.isMouseDown = false;
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.isMouseDown) return;
    this.cameraMouseDelta.x += e.movementX;
    this.cameraMouseDelta.y += e.movementY;
  };

  private handleWheel = (e: WheelEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.webgl-container')) {
      e.preventDefault();
      this.zoomDelta += Math.sign(e.deltaY) * 0.5;
    }
  };

  /**
   * Samples movement input normalized in range [-1, 1]
   */
  public sampleInput(driving = false): MovementInput {
    let moveX = 0;
    let moveZ = 0;

    // 1. Keyboard sampling
    if (this.keys['w'] || this.keys['arrowup']) moveZ += 1;
    if (this.keys['s'] || this.keys['arrowdown']) moveZ -= 1;
    if (this.keys['a'] || this.keys['arrowleft']) moveX -= 1;
    if (this.keys['d'] || this.keys['arrowright']) moveX += 1;

    // Normalise keyboard diagonal input
    if (!driving && moveX !== 0 && moveZ !== 0) {
      const invLen = 1 / Math.SQRT2;
      moveX *= invLen;
      moveZ *= invLen;
    }

    // 2. Touch joystick (takes precedence if active)
    if (this.isTouchActive) {
      const { x, y } = this.joystickVector;
      moveX = x;
      moveZ = -y;
      if (driving) {
        // Ignore tiny thumb drift and soften small corrections near centre.
        const turn = Math.max(0, (Math.abs(moveX) - 0.07) / 0.93);
        moveX = Math.sign(moveX) * turn * (0.58 + 0.42 * turn);
        // A thumb pushed sideways is rarely level: without this, hard steering also braked the car.
        moveZ = Math.sign(moveZ) * Math.max(0, (Math.abs(moveZ) - 0.2) / 0.8);
      } else {
        // A short dead zone keeps the player still at rest. Reach full pace before the edge.
        const magnitude = Math.hypot(x, y);
        const deflection = Math.min(1, Math.max(0, (magnitude - 0.08) / 0.77));
        const scale = magnitude > 0 ? deflection / magnitude : 0;
        moveX *= scale;
        moveZ *= scale;
      }
    }

    // On-screen wheel and pedals; the keyboard still works for whichever of them is not touched.
    if (driving) {
      if (this.wheel.steer !== 0) moveX = this.wheel.steer;
      if (this.wheel.gas || this.wheel.brake) moveZ = this.pedals();
    }

    // 3. Sprint modifier
    const isShiftDown = !!(this.keys['shift']);
    const isRunning = isShiftDown || this.isRunToggled;

    // 4. One-shot action capture
    const action = this.requestedAction;
    this.requestedAction = undefined;

    this.sequence++;

    return {
      moveX,
      moveZ,
      isRunning,
      actionRequested: this.isActionPressed,
      requestedAction: action,
      sequence: this.sequence,
      timestamp: performance.now(),
    };
  }

  /** Pedals held now, on screen or on the keyboard: 1 gas, -1 brake / reverse. With both on-screen pedals down the brake wins. */
  public pedals(): number {
    if (this.wheel.brake) return -1;
    if (this.wheel.gas) return 1;
    return (this.keys['w'] || this.keys['arrowup'] ? 1 : 0) - (this.keys['s'] || this.keys['arrowdown'] ? 1 : 0);
  }

  /**
   * Consume and reset camera rotation deltas for current frame
   */
  public consumeCameraDelta(): { yawDelta: number; pitchDelta: number; zoomDelta: number } {
    const yaw = (this.cameraMouseDelta.x * 0.0035) + (this.cameraTouchDelta.x * 0.005);
    const pitch = (this.cameraMouseDelta.y * 0.003) + (this.cameraTouchDelta.y * 0.004);
    const zoom = this.zoomDelta;

    this.cameraMouseDelta.x = 0;
    this.cameraMouseDelta.y = 0;
    this.cameraTouchDelta.x = 0;
    this.cameraTouchDelta.y = 0;
    this.zoomDelta = 0;

    return { yawDelta: yaw, pitchDelta: pitch, zoomDelta: zoom };
  }
}

export const inputManager = new InputManager();
