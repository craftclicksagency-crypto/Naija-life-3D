/**
 * Dev-only frame-pacing recorder for the geographic viewer (test hook window.__geoRec).
 * While recording, every frame stores its duration and renderer counters, and subsystems log
 * events (near-detail cell arrival, eviction, shadow-map render), so slow frames can be
 * attributed to a cause. Idle cost when not recording: one boolean check per frame.
 */
export interface FrameRecord { t: number; dt: number; calls: number; tris: number; programs: number; geometries: number; textures: number; shadow: number; cells: number; pending: number; renderMs: number; heapMB: number; x: number; z: number }
export interface RecEvent { t: number; type: string; ms?: number; detail?: unknown }

export const rec = {
  on: false,
  frames: [] as FrameRecord[],
  events: [] as RecEvent[],
  start() { this.frames = []; this.events = []; this.on = true; },
  stop() { this.on = false; return { frames: this.frames, events: this.events }; },
  event(type: string, ms?: number, detail?: unknown) { if (this.on) this.events.push({ t: performance.now(), type, ms, detail }); },
  /** CPU time of the last renderer.render() call (ms): long when the CPU waits on the GPU. */
  lastRenderMs: 0,
};
((import.meta.env?.DEV ? window : {}) as unknown as { __geoRec: typeof rec }).__geoRec = rec;
