import { describe, expect, it } from "vitest";
import { FixedStepLoop, MAX_STEPS_PER_WAKE } from "../../src/worker/stepLoop";
import { SIM_STEP_MS } from "../../src/shared/tickRate";
import { fakeClock } from "./support/workerFixtures";

function makeLoop(): {
  loop: FixedStepLoop;
  clock: ReturnType<typeof fakeClock>;
  steps: () => number;
} {
  const clock = fakeClock(1000);
  let steps = 0;
  const loop = new FixedStepLoop(clock.now, () => {
    steps++;
  });
  return { loop, clock, steps: () => steps };
}

describe("FixedStepLoop", () => {
  it("steps at 20 Hz and catches up at most 5 steps per wake", () => {
    expect(SIM_STEP_MS).toBe(50);
    expect(MAX_STEPS_PER_WAKE).toBe(5);
  });

  it("runs no step before a full interval has elapsed", () => {
    const { loop, clock, steps } = makeLoop();
    clock.advance(49);
    expect(loop.wake()).toBe(0);
    expect(steps()).toBe(0);
  });

  it("runs one step per interval and keeps the remainder without drift", () => {
    const { loop, clock, steps } = makeLoop();
    for (let i = 0; i < 100; i++) {
      clock.advance(30);
      loop.wake();
    }
    expect(steps()).toBe(60);
  });

  it("caps catch-up steps per wake and drops the backlog beyond it", () => {
    const { loop, clock, steps } = makeLoop();
    clock.advance(SIM_STEP_MS * 100);
    expect(loop.wake()).toBe(MAX_STEPS_PER_WAKE);
    expect(steps()).toBe(MAX_STEPS_PER_WAKE);
    clock.advance(SIM_STEP_MS);
    expect(loop.wake()).toBe(1);
  });

  it("keeps the fractional remainder after a capped wake", () => {
    const { loop, clock } = makeLoop();
    clock.advance(SIM_STEP_MS * 100 + 20);
    loop.wake();
    clock.advance(30);
    expect(loop.wake()).toBe(1);
  });

  it("does not step while paused and does not replay the paused time on resume", () => {
    const { loop, clock, steps } = makeLoop();
    loop.pause();
    clock.advance(10_000);
    expect(loop.wake()).toBe(0);
    loop.resume();
    clock.advance(SIM_STEP_MS);
    expect(loop.wake()).toBe(1);
    expect(steps()).toBe(1);
  });

  it("does not replay time that passed before resume even without a wake while paused", () => {
    const { loop, clock } = makeLoop();
    loop.pause();
    clock.advance(10_000);
    loop.resume();
    clock.advance(SIM_STEP_MS);
    expect(loop.wake()).toBe(1);
  });

  it("ignores time that went backwards", () => {
    const { loop, clock } = makeLoop();
    clock.advance(-500);
    expect(loop.wake()).toBe(0);
    clock.advance(SIM_STEP_MS);
    expect(loop.wake()).toBe(1);
  });

  it("scales elapsed time by the speed multiplier", () => {
    const { loop, clock } = makeLoop();
    loop.setSpeed(2);
    clock.advance(SIM_STEP_MS);
    expect(loop.wake()).toBe(2);
  });

  it("accepts the upper speed bound of 8", () => {
    const { loop, clock } = makeLoop();
    loop.setSpeed(8);
    clock.advance(SIM_STEP_MS / 8);
    expect(loop.wake()).toBe(1);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 9])("rejects speed %s", (speed) => {
    expect(() => {
      makeLoop().loop.setSpeed(speed);
    }).toThrow(RangeError);
  });

  it("produces the same step count however the same duration is chunked", () => {
    const totals = [[50, 50, 50, 50], [200], [7, 193], [13, 37, 150]].map((chunks) => {
      const { loop, clock } = makeLoop();
      let total = 0;
      for (const chunk of chunks) {
        clock.advance(chunk);
        total += loop.wake();
      }
      return total;
    });
    expect(totals).toEqual([4, 4, 4, 4]);
  });

  it("ignores resume while running so spam does not lose elapsed time", () => {
    const { loop, clock, steps } = makeLoop();
    clock.advance(25);
    loop.resume();
    clock.advance(25);
    loop.wake();
    expect(steps()).toBe(1);
  });
});
