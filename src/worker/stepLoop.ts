import { TICKS_PER_SECOND } from "../shared/tickRate";

export const SIM_STEP_MS = 1000 / TICKS_PER_SECOND;
export const MAX_STEPS_PER_WAKE = 5;
export const MAX_SPEED = 8;

export class FixedStepLoop {
  private accumulatedMs = 0;
  private lastWakeMs: number;
  private paused = false;
  private speed = 1;

  constructor(
    private readonly now: () => number,
    private readonly onStep: () => void,
  ) {
    this.lastWakeMs = now();
  }

  wake(): number {
    const current = this.now();
    const elapsed = Math.max(0, current - this.lastWakeMs);
    this.lastWakeMs = current;
    if (this.paused) return 0;
    this.accumulatedMs += elapsed * this.speed;
    const due = Math.floor(this.accumulatedMs / SIM_STEP_MS);
    const steps = Math.min(due, MAX_STEPS_PER_WAKE);
    this.accumulatedMs %= SIM_STEP_MS;
    for (let step = 0; step < steps; step++) this.onStep();
    return steps;
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    if (!this.paused) return;
    this.lastWakeMs = this.now();
    this.paused = false;
  }

  setSpeed(multiplier: number): void {
    if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier > MAX_SPEED) {
      throw new RangeError(`speed must be in (0, ${String(MAX_SPEED)}]`);
    }
    this.speed = multiplier;
  }
}
