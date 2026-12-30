export const TRACER_SECONDS = 0.16;
export const IMPACT_SECONDS = 0.28;

const TRACER_WIDTH = 0.12;
const IMPACT_START_SCALE = 0.75;
const IMPACT_END_SCALE = 0.15;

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
