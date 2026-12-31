import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachSimHost,
  intervalSchedule,
  WAKE_INTERVAL_MS,
  type WorkerScope,
} from "../../src/worker/attach";
import type { Sim } from "../../src/sim/tick";
import { SIM_STEP_MS } from "../../src/shared/tickRate";
import {
  fakeClock,
  fakeScheduler,
  initMessage,
  makeTestSim,
  recordingPort,
} from "./support/workerFixtures";

function scope(): WorkerScope & ReturnType<typeof recordingPort> {
  const port = recordingPort();
  return Object.assign(port, { onmessage: null as WorkerScope["onmessage"] });
}

function attach(
  clock = fakeClock(),
  prepare: (sim: Sim) => void = () => undefined,
): {
  target: ReturnType<typeof scope>;
  scheduler: ReturnType<typeof fakeScheduler>;
  clock: ReturnType<typeof fakeClock>;
  dispose: () => void;
} {
  const target = scope();
  const scheduler = fakeScheduler();
  const dispose = attachSimHost(target, {
    now: clock.now,
    schedule: scheduler.schedule,
    createSim: (init) => {
      const sim = makeTestSim(init);
      prepare(sim);
      return sim;
    },
  });
  return { target, scheduler, clock, dispose };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("attachSimHost", () => {
  it("schedules one wake every 25 ms and steps on the injected clock", () => {
    const { target, scheduler, clock } = attach();
    expect(scheduler.intervals).toEqual([25]);
    expect(WAKE_INTERVAL_MS).toBe(25);
    target.onmessage?.({ data: initMessage });
    for (let i = 0; i < 4; i++) {
      clock.advance(SIM_STEP_MS);
      scheduler.fire();
    }
    expect(target.snapshots().map((s) => s.tick)).toEqual([1, 2, 3, 4]);
  });

  it("posts one snapshot for a wake that ran five catch-up steps, carrying every step's event in order", () => {
    const { target, scheduler, clock } = attach(fakeClock(), (sim) => {
      let n = 0;
      vi.spyOn(sim, "step").mockImplementation(() => [
        { type: "slabPlaced", player: 0, x: ++n, y: 0 },
      ]);
    });
    target.onmessage?.({ data: initMessage });
    clock.advance(SIM_STEP_MS * 5);
    scheduler.fire();
    const snapshots = target.snapshots();
    expect(snapshots.map((s) => s.tick)).toEqual([0]);
    expect(snapshots[0]?.events.map((e) => (e.type === "slabPlaced" ? e.x : -1))).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });

  it("posts nothing for a wake that ran no step", () => {
    const { target, scheduler, clock } = attach();
    target.onmessage?.({ data: initMessage });
    scheduler.fire();
    expect(target.snapshots()).toEqual([]);
    clock.advance(SIM_STEP_MS * 3);
    scheduler.fire();
    clock.advance(SIM_STEP_MS * 2);
    scheduler.fire();
    expect(target.snapshots().map((s) => s.tick)).toEqual([3, 5]);
  });

  it("routes malformed input to an error message", () => {
    const { target } = attach();
    target.onmessage?.({ data: 42 });
    expect(target.posted.map((p) => p.message.type)).toEqual(["error"]);
  });

  it("cancels the schedule and detaches on dispose", () => {
    const { target, scheduler, clock, dispose } = attach();
    target.onmessage?.({ data: initMessage });
    dispose();
    clock.advance(SIM_STEP_MS * 3);
    scheduler.fire();
    expect(scheduler.cancelled).toBe(1);
    expect(target.onmessage).toBeNull();
    expect(target.posted).toEqual([]);
  });

  it("ignores a message delivered to a handler captured before dispose", () => {
    const { target, dispose } = attach();
    const handler = target.onmessage;
    dispose();
    handler?.({ data: 42 });
    expect(target.posted).toEqual([]);
  });
});

describe("worker entry file", () => {
  it("runs level-01 on performance.now and the global interval timer", async () => {
    const target = scope();
    vi.stubGlobal("self", target);
    let wake: (() => void) | undefined;
    const setTimer = vi.spyOn(globalThis, "setInterval").mockImplementation(((
      callback: () => void,
    ) => {
      wake = callback;
      return 7;
    }) as unknown as typeof setInterval);
    const clearTimer = vi.spyOn(globalThis, "clearInterval").mockImplementation(() => undefined);
    let time = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => time);
    vi.spyOn(Date, "now").mockImplementation(() => {
      throw new Error("the worker must not read the wall clock");
    });
    vi.resetModules();
    await import("../../src/worker/sim.worker");
    expect(setTimer).toHaveBeenCalledWith(expect.any(Function), WAKE_INTERVAL_MS);
    target.onmessage?.({
      data: { type: "init", level: "level-01", factions: ["meridian", "tessarine"], seed: 3 },
    });
    time += SIM_STEP_MS;
    wake?.();
    expect(target.snapshots().map((s) => s.tick)).toEqual([1]);
    expect(clearTimer).not.toHaveBeenCalled();
  });
});

describe("intervalSchedule", () => {
  it("fires on the interval until cancelled", () => {
    vi.useFakeTimers();
    let fired = 0;
    const cancel = intervalSchedule(() => fired++, 10);
    vi.advanceTimersByTime(35);
    cancel();
    vi.advanceTimersByTime(100);
    vi.useRealTimers();
    expect(fired).toBe(3);
  });
});
