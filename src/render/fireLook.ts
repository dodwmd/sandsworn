export const TRACER_SECONDS = 0.3;
export const IMPACT_SECONDS = 0.45;
export const MAX_STEP_SECONDS = 0.05;

const TRACER_WIDTH = 0.22;
const IMPACT_START_SCALE = 1.3;
const IMPACT_END_SCALE = 0.3;

function remaining(age: number, lifetime: number): number {
  return Math.min(1, Math.max(0, 1 - age / lifetime));
}

export function tracerWidth(age: number): number {
  return TRACER_WIDTH * remaining(age, TRACER_SECONDS);
}

export function impactScale(age: number): number {
  if (age >= IMPACT_SECONDS) return 0;
  const progress = 1 - remaining(age, IMPACT_SECONDS);
  return IMPACT_START_SCALE + (IMPACT_END_SCALE - IMPACT_START_SCALE) * progress;
}
