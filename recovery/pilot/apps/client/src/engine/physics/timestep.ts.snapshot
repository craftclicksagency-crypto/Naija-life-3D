/** Deterministic frame slicing shared by character and vehicle simulation. */
export interface FixedStepPlan { frame: number; steps: number; step: number }

export function fixedStepPlan(rawDelta: number, maxFrame = 0.05, quantum = 1 / 60): FixedStepPlan {
  const frame = Math.min(Math.max(Number.isFinite(rawDelta) ? rawDelta : 0, 0), maxFrame);
  const steps = Math.max(1, Math.ceil(frame / quantum - 1e-9));
  return { frame, steps, step: frame / steps };
}
