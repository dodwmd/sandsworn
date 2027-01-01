import { SIM_STEP_MS } from "../shared/tickRate";

const STEPS_BEFORE_STALL = 4;

/**
 * The worker wakes every 25 ms and posts one snapshot per wake that ran a
 * 50 ms step, so real gaps run from 25 ms up, longer when a wake is late. At 0.25x speed the worker steps every
 * 200 ms; anything longer is a stall (pause, hidden tab, slow start-up) and
 * must not stretch the next interpolation.
 */
export const MAX_ARRIVAL_INTERVAL_SECONDS = (STEPS_BEFORE_STALL * SIM_STEP_MS) / 1000;

export class ArrivalClock {
  private arrived = false;
  private lastArrival = 0;
  private interval = 0;

  arrive(now: number): void {
    if (!Number.isFinite(now) || (this.arrived && now < this.lastArrival)) return;
    if (this.arrived && now > this.lastArrival) {
      this.interval = Math.min(now - this.lastArrival, MAX_ARRIVAL_INTERVAL_SECONDS);
    }
    this.arrived = true;
    this.lastArrival = now;
  }

  alpha(now: number): number {
    if (this.interval <= 0) return 1;
    const elapsed = Number.isFinite(now) ? Math.max(0, now - this.lastArrival) : 0;
    return Math.min(1, elapsed / this.interval);
  }
}
