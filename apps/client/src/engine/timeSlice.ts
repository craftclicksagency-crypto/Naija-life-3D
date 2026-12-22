/**
 * Long jobs done a little per frame, so the game keeps drawing and answering while an area is prepared.
 * A job is a generator that yields wherever it may be paused. Pure (no three.js, no React).
 */
export type Job<T = void> = Generator<void, T, void>;

/** How long a job may work before the next frame is let through (ms). Longer while a loading screen covers the game. */
export const PACE = { play: 10, covered: 60 } as const;
let budget: number = PACE.play;
export const setPace = (p: keyof typeof PACE) => { budget = PACE[p]; };

/** After the next drawn frame; 60 ms at most, since a hidden or paused game draws none. */
const nextFrame = () => new Promise<void>((done) => {
  if (typeof requestAnimationFrame !== 'function') { setTimeout(done, 0); return; }
  let over = false;
  const go = () => { if (!over) { over = true; clearTimeout(t); setTimeout(done, 0); } };
  const t = setTimeout(go, 60);
  requestAnimationFrame(go);
});

/** Run a job across frames. `stop`: asked between steps; true abandons it (the result is then null). */
export async function inSlices<T>(job: Job<T>, stop?: () => boolean): Promise<T | null> {
  let t = performance.now();
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
    if (performance.now() - t < budget) continue;
    await nextFrame();
    if (stop?.()) { job.return(undefined as never); return null; }
    t = performance.now();
  }
}
/** Run a job at once, for callers that need the result now. */
export function atOnce<T>(job: Job<T>): T {
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}
