import type { InputManager } from './InputManager';

/**
 * The on-screen stick: turns one finger into inputManager.joystickVector (MobileControls draws it).
 *
 * Getting in or out of a car, opening a menu or leaving the app clears all input on purpose, so a held walking push never
 * drives the car. The finger may still be down: the stick then takes the finger's next position as its new centre. The car
 * stays still until the finger moves from there, and the player does not have to lift it and press again.
 */
const RADIUS = 46; // pixels

export class TouchStick {
  private id: number | null = null;
  private centre = { x: 0, y: 0 };
  private clears = 0;
  private readonly input: InputManager;
  constructor(input: InputManager) { this.input = input; }

  /** `touches` is every finger on the screen: a finger that vanished without a touch end must not block the stick. */
  start(id: number, x: number, y: number, centre: { x: number; y: number }, touches: number[]): { x: number; y: number } | null {
    if (this.id !== null && this.id !== id && touches.includes(this.id)) return null;
    this.id = id; this.centre = { ...centre }; this.clears = this.input.clears;
    return this.point(x, y);
  }
  /** The knob's offset in pixels, or null when the finger is not the stick's. */
  move(id: number, x: number, y: number): { x: number; y: number } | null {
    if (id !== this.id) return null;
    if (this.clears !== this.input.clears) { this.clears = this.input.clears; this.centre = { x, y }; }
    return this.point(x, y);
  }
  end(id: number): boolean {
    if (id !== this.id) return false;
    this.release();
    return true;
  }
  release() {
    if (this.id === null) return;
    this.id = null;
    this.input.joystickVector = { x: 0, y: 0 };
    this.input.isTouchActive = false;
  }
  private point(x: number, y: number) {
    let dx = x - this.centre.x, dy = y - this.centre.y;
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) { dx *= RADIUS / d; dy *= RADIUS / d; }
    this.input.joystickVector = { x: dx / RADIUS, y: dy / RADIUS };
    this.input.isTouchActive = true;
    return { x: dx, y: dy };
  }
}
