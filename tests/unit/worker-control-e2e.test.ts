import { describe, expect, it } from "vitest";
import type { ServerMessage } from "../../src/game/protocol";
import { SimClient, type Transport } from "../../src/game/simClient";
import { attachSimHost, type WorkerScope } from "../../src/worker/attach";
import { MAX_STEPS_PER_WAKE } from "../../src/worker/stepLoop";
import { SIM_STEP_MS } from "../../src/shared/tickRate";
import { fakeClock, fakeScheduler, makeTestSim } from "./support/workerFixtures";

interface Rig {
  client: SimClient;
  ticks: number[];
  events: string[];
  errors: string[];
  elapse: (ms: number) => void;
}

function rig(): Rig {
  const clock = fakeClock();
  const scheduler = fakeScheduler();
  const ticks: number[] = [];
  const events: string[] = [];
  const errors: string[] = [];
  let deliver: Transport["onmessage"] = null;
  const scope: WorkerScope = {
    onmessage: null,
    postMessage: (message: ServerMessage) => {
      deliver?.({ data: message });
    },
  };
  attachSimHost(scope, { now: clock.now, schedule: scheduler.schedule, createSim: makeTestSim });
  const transport: Transport = {
    postMessage: (message) => scope.onmessage?.({ data: structuredClone(message) }),
    get onmessage() {
      return deliver;
    },
    set onmessage(next) {
      deliver = next;
    },
  };
  const client = new SimClient(transport);
  client.onSnapshot((s) => {
    ticks.push(s.tick);
    for (const event of s.events) events.push(event.type);
  });
  client.onError((m) => errors.push(m));
  client.init({ level: "test", factions: ["a", "b"], seed: 7 });
  const elapse = (ms: number): void => {
    clock.advance(ms);
    scheduler.fire();
  };
  return { client, ticks, events, errors, elapse };
}

describe("control end to end", () => {
  it("pause stops ticks and resume restarts them without a catch-up burst", () => {
    const { client, ticks, elapse } = rig();
    elapse(SIM_STEP_MS);
    client.pause();
    for (let i = 0; i < 20; i++) elapse(SIM_STEP_MS);
    expect(ticks).toEqual([1]);
    client.resume();
    elapse(SIM_STEP_MS);
    expect(ticks).toEqual([1, 2]);
    elapse(SIM_STEP_MS * 100);
    expect(ticks).toHaveLength(2 + MAX_STEPS_PER_WAKE);
  });

  it("speed changes the tick rate", () => {
    const { client, ticks, elapse } = rig();
    elapse(SIM_STEP_MS);
    client.setSpeed(2);
    elapse(SIM_STEP_MS);
    expect(ticks).toEqual([1, 2, 3]);
    client.setSpeed(0.5);
    elapse(SIM_STEP_MS);
    elapse(SIM_STEP_MS);
    expect(ticks).toEqual([1, 2, 3, 4]);
  });

  it("queues commands submitted while paused and applies them on resume", () => {
    const { client, ticks, events, elapse } = rig();
    client.pause();
    client.submit([{ type: "stop", unitIds: [999] }]);
    client.flush();
    elapse(SIM_STEP_MS * 4);
    expect(ticks).toEqual([]);
    expect(events).toEqual([]);
    client.resume();
    elapse(SIM_STEP_MS);
    expect(events).toEqual(["commandRejected"]);
    expect(ticks).toEqual([1]);
  });

  it("reports an invalid speed as an error and keeps the previous speed", () => {
    const { client, ticks, errors, elapse } = rig();
    client.setSpeed(2);
    client.setSpeed(9);
    elapse(SIM_STEP_MS);
    expect(errors).toEqual(["control.value must be a speed in (0, 8]"]);
    expect(ticks).toEqual([1, 2]);
  });
});
