import type { InputManager } from './InputManager';

/**
 * The on-screen steering wheel (ui/DrivingControls.tsx draws it): one finger turns it round its centre. It writes
 * inputManager.wheel.steer, which sampleInput(true) reads.
 *
 * Opening a menu or leaving the app clears all input: a finger still on the wheel then carries on from straight ahead.
 */
export const WHEEL_LOCK = (110 * Math.PI) / 180; // turn of the drawn wheel for full steering
const HUB = 12; // pixels: so near the centre a tiny movement would be a huge turn

export class SteeringWheel {
  private id: number | null = null;
  private last: number | null = null;
  private angle = 0;
  private clears = 0;
  private readonly input: InputManager;
  constructor(input: InputManager) { this.input = input; }

  get held() { return this.id !== null; }

  /** dx, dy: the finger from the wheel's centre (pixels, y down). False if another finger has the wheel. */
  start(id: number, dx: number, dy: number): boolean {
    if (this.id !== null && this.id !== id) return false;
    this.id = id; this.angle = 0; this.last = null; this.clears = this.input.clears;
    this.move(id, dx, dy);
    return true;
  }
  move(id: number, dx: number, dy: number) {
    if (id !== this.id) return;
    if (this.clears !== this.input.clears) { this.clears = this.input.clears; this.angle = 0; this.last = null; }
    if (Math.hypot(dx, dy) < HUB) { this.last = null; return; }
    const a = Math.atan2(dy, dx); // y down: grows clockwise, i.e. to the right
    if (this.last !== null) {
      const d = Math.atan2(Math.sin(a - this.last), Math.cos(a - this.last));
      this.angle = Math.max(-WHEEL_LOCK, Math.min(WHEEL_LOCK, this.angle + d));
    }
    this.last = a;
    this.input.wheel.steer = this.angle / WHEEL_LOCK;
  }
  end(id: number) { if (id === this.id) this.release(); }
  release() {
    if (this.id === null) return;
    this.id = null; this.last = null; this.angle = 0;
    this.input.wheel.steer = 0;
  }
}
