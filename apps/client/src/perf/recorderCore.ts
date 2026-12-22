/**
 * Arithmetic of the device test recorder (pure: tests/geo/perf-recorder.test.ts). Frame times go into 1 ms buckets, so a
 * 30-minute session costs a fixed, small amount of memory and is summarised without keeping every frame.
 */
const BUCKETS = 1001; // 0–999 ms, then "1 s or longer"

export class FrameStats {
  readonly h = new Uint32Array(BUCKETS);
  frames = 0; ms = 0; max = 0;
  add(dt: number) {
    this.h[Math.min(BUCKETS - 1, Math.max(0, Math.round(dt)))]++;
    this.frames++; this.ms += dt; this.max = Math.max(this.max, dt);
  }
  /** Frame time that the fraction `q` of frames did not exceed (ms, 1 ms steps; frames of 1 s or more read 1000). */
  percentile(q: number): number {
    const want = q * this.frames; let seen = 0;
    for (let i = 0; i < BUCKETS; i++) { seen += this.h[i]; if (seen >= want && seen > 0) return i; }
    return 0;
  }
  over(ms: number): number { let n = 0; for (let i = ms + 1; i < BUCKETS; i++) n += this.h[i]; return n; }
  summary() {
    const r = (x: number) => Math.round(x * 10) / 10;
    return {
      seconds: r(this.ms / 1000), frames: this.frames, avgFps: this.ms ? r((this.frames * 1000) / this.ms) : 0,
      p50: this.percentile(0.5), p95: this.percentile(0.95), p99: this.percentile(0.99), maxMs: Math.round(this.max),
      // 34 ms: a 30 fps frame on a 60 Hz screen, with 1 ms of timer rounding
      pctWithin30fps: this.frames ? r((100 * (this.frames - this.over(34))) / this.frames) : 0,
      over50ms: this.over(50), over100ms: this.over(100), over250ms: this.over(250), over1s: this.h[BUCKETS - 1],
    };
  }
}

/** What the player is doing, for grouping frame times. */
export function activityOf(s: { menu: boolean; playing: boolean; inVehicle: boolean; driver: boolean; speed: number }): string {
  if (!s.playing) return 'title';
  if (s.menu) return 'menu';
  if (s.inVehicle) return Math.abs(s.speed) < 0.5 ? 'in-car-stopped' : s.driver ? 'driving' : 'passenger';
  return s.speed < 0.2 ? 'standing' : 'walking';
}
