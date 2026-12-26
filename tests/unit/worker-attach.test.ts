import { afterEach, describe, expect, it, vi } from "vitest";
import { attachSimHost, WAKE_INTERVAL_MS, type WorkerScope } from "../../src/worker/attach";
import { SIM_STEP_MS } from "../../src/worker/stepLoop";
import { fakeClock, initMessage, makeTestSim, recordingPort } from "./support/workerFixtures";

function scope(): WorkerScope & ReturnType<typeof recordingPort> {
  const port = recordingPort();
  return Object.assign(port, { onmessage: null as WorkerScope["onmessage"] });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("attachSimHost", () => {
  it("steps the sim on timer wakeups driven by the injected clock", () => {
    vi.useFakeTimers();
    const target = scope();
    const clock = fakeClock();
    attachSimHost(target, { now: clock.now, createSim: makeTestSim });
    target.onmessage?.({ data: initMessage });
    for (let i = 0; i < 4; i++) {
      clock.advance(SIM_STEP_MS);
      vi.advanceTimersByTime(WAKE_INTERVAL_MS);
    }
    expect(target.snapshots().map((s) => s.tick)).toEqual([1, 2, 3, 4]);
  });

  it("routes malformed input to an error message", () => {
    vi.useFakeTimers();
    const target = scope();
    attachSimHost(target, { now: fakeClock().now, createSim: makeTestSim });
    target.onmessage?.({ data: 42 });
    expect(target.posted.map((p) => p.message.type)).toEqual(["error"]);
  });

  it("stops the timer and detaches on dispose", () => {
    vi.useFakeTimers();
    const target = scope();
    const clock = fakeClock();
    const dispose = attachSimHost(target, { now: clock.now, createSim: makeTestSim });
    target.onmessage?.({ data: initMessage });
    dispose();
    clock.advance(SIM_STEP_MS * 3);
    vi.advanceTimersByTime(WAKE_INTERVAL_MS * 3);
    expect(target.onmessage).toBeNull();
    expect(target.posted).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores a message delivered to a handler captured before dispose", () => {
    vi.useFakeTimers();
    const target = scope();
    const dispose = attachSimHost(target, { now: fakeClock().now, createSim: makeTestSim });
    const handler = target.onmessage;
    dispose();
    handler?.({ data: 42 });
    expect(target.posted).toEqual([]);
  });

  it("wires the entry file to the worker global scope", async () => {
    vi.useFakeTimers();
    const target = scope();
    vi.stubGlobal("self", target);
    vi.resetModules();
    await import("../../src/worker/sim.worker");
    expect(target.onmessage).toBeTypeOf("function");
    target.onmessage?.({ data: { type: "commands", cmds: [] } });
    expect(target.posted.map((p) => p.message.type)).toEqual(["error"]);
    vi.clearAllTimers();
  });
});
