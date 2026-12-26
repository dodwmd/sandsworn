const SIM_STEP_SECONDS = 0.05;
const STEPS_BEFORE_STALL = 4;

/**
 * The worker runs up to five 50 ms steps per wake, so snapshots normally
 * arrive within a few steps of each other. A longer gap is a stall (pause,
 * hidden tab, slow start-up) and must not stretch the next interpolation.
 */
export const MAX_ARRIVAL_INTERVAL_SECONDS = STEPS_BEFORE_STALL * SIM_STEP_SECONDS;

export class ArrivalClock {
  private arrived = false;
  private sinceArrival = 0;
  private interval = 0;

  arrive(): void {
    if (this.arrived && this.sinceArrival > 0) {
      this.interval = Math.min(this.sinceArrival, MAX_ARRIVAL_INTERVAL_SECONDS);
    }
    this.arrived = true;
    this.sinceArrival = 0;
  }

  advance(deltaSeconds: number): void {
    if (!this.arrived || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) return;
    this.sinceArrival += deltaSeconds;
  }

  alpha(): number {
    if (this.interval <= 0) return 1;
    return Math.min(1, this.sinceArrival / this.interval);
  }
}
