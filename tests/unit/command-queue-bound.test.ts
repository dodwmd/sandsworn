import { describe, expect, it } from "vitest";
import { CommandQueue, MAX_QUEUED_COMMANDS } from "../../src/sim/commands";
import type { InitMessage, ServerMessage } from "../../src/game/protocol";
import { SimClient, type Transport } from "../../src/game/simClient";
import { attachSimHost, type WorkerScope } from "../../src/worker/attach";
import type { Sim } from "../../src/sim/tick";
import { SIM_STEP_MS } from "../../src/worker/stepLoop";
import { makeSim } from "./sim-fixture";
import { fakeClock, fakeScheduler, makeTestSim } from "./support/workerFixtures";

const entry = (player: number, n = 0): { player: number; command: unknown } => ({
  player,
  command: { n },
});

describe("CommandQueue bound", () => {
  it("documents the cap as 1024", () => {
    expect(MAX_QUEUED_COMMANDS).toBe(1024);
  });

  it.each([
    ["cap minus 1", -1],
    ["cap", 0],
  ])("keeps every command at %s", (_title, offset) => {
    const queue = new CommandQueue();
    for (let i = 0; i < MAX_QUEUED_COMMANDS + offset; i++) queue.push(entry(0, i));
    const drained = queue.drain();
    expect(drained).toHaveLength(MAX_QUEUED_COMMANDS + offset);
    expect(drained.every((queued) => queued.rejection === undefined)).toBe(true);
  });

  it("rejects the newest command at cap+1 and keeps the older ones in order", () => {
    const queue = new CommandQueue();
    for (let i = 0; i <= MAX_QUEUED_COMMANDS; i++) queue.push(entry(0, i));
    const drained = queue.drain();
    expect(drained).toHaveLength(MAX_QUEUED_COMMANDS + 1);
    expect(drained[MAX_QUEUED_COMMANDS - 1]).toEqual(entry(0, MAX_QUEUED_COMMANDS - 1));
    expect(drained[MAX_QUEUED_COMMANDS]).toEqual({
      player: 0,
      command: null,
      rejection: "tooManyCommands",
    });
  });

  it("reports one rejection per overflowing player in first overflow order, bounded", () => {
    const queue = new CommandQueue();
    for (let i = 0; i < MAX_QUEUED_COMMANDS; i++) queue.push(entry(0, i));
    for (let i = 0; i < 5000; i++) queue.push(entry(i % 2 === 0 ? 1 : 0, i));
    const rejected = queue.drain().slice(MAX_QUEUED_COMMANDS);
    expect(rejected.map((queued) => queued.player)).toEqual([1, 0]);
    expect(rejected.every((queued) => queued.rejection === "tooManyCommands")).toBe(true);
  });

  it("accepts a full queue again after drain and reports no stale overflow", () => {
    const queue = new CommandQueue();
    for (let i = 0; i < MAX_QUEUED_COMMANDS + 3; i++) queue.push(entry(0, i));
    queue.drain();
    for (let i = 0; i < MAX_QUEUED_COMMANDS; i++) queue.push(entry(0, i));
    const drained = queue.drain();
    expect(drained).toHaveLength(MAX_QUEUED_COMMANDS);
    expect(drained.every((queued) => queued.rejection === undefined)).toBe(true);
  });
});

describe("Sim command bound", () => {
  it("applies commands under the cap and rejects the overflow on the next step", () => {
    const { sim, mine } = makeSim();
    for (let i = 0; i < MAX_QUEUED_COMMANDS + 10; i++) {
      sim.submit({ type: "stop", unitIds: [mine] }, 0);
    }
    const events = sim.step();
    expect(sim.log).toHaveLength(MAX_QUEUED_COMMANDS);
    expect(events).toEqual([{ type: "commandRejected", reason: "tooManyCommands", player: 0 }]);
  });

  it("keeps the first commands in submission order and drops the newest", () => {
    const { sim, mine } = makeSim();
    for (let i = 0; i < MAX_QUEUED_COMMANDS + 1; i++) {
      sim.submit({ type: "move", unitIds: [mine], x: i % 8, y: 1 }, 0);
    }
    sim.step();
    expect(sim.log).toHaveLength(MAX_QUEUED_COMMANDS);
    const xs = sim.log.map((logged) => (logged.command as { x: number }).x);
    expect(xs).toEqual(Array.from({ length: MAX_QUEUED_COMMANDS }, (_, i) => i % 8));
  });

  it("is deterministic for the same submission sequence", () => {
    const run = (): unknown => {
      const { sim, mine } = makeSim();
      for (let i = 0; i < MAX_QUEUED_COMMANDS + 7; i++) {
        sim.submit({ type: "stop", unitIds: [mine] }, i % 3 === 0 ? 1 : 0);
      }
      return [sim.step(), sim.log];
    };
    expect(run()).toEqual(run());
  });
});

function pausedRig(): {
  client: SimClient;
  sim: () => Sim;
  events: { type: string; reason?: string }[];
  elapse: (ms: number) => void;
} {
  const clock = fakeClock();
  const scheduler = fakeScheduler();
  const events: { type: string; reason?: string }[] = [];
  let created: Sim | undefined;
  const createSim = (init: InitMessage): Sim => (created = makeTestSim(init));
  let deliver: Transport["onmessage"] = null;
  const scope: WorkerScope = {
    onmessage: null,
    postMessage: (message: ServerMessage) => {
      deliver?.({ data: message });
    },
  };
  attachSimHost(scope, { now: clock.now, schedule: scheduler.schedule, createSim });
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
  client.onSnapshot((s) => events.push(...(s.events as { type: string; reason?: string }[])));
  client.init({ level: "test", factions: ["a", "b"], seed: 7 });
  return {
    client,
    sim: () => created as Sim,
    events,
    elapse: (ms) => {
      clock.advance(ms);
      scheduler.fire();
    },
  };
}

function submitInBatches(client: SimClient, total: number, command: unknown): void {
  for (let sent = 0; sent < total; sent += 100) {
    const batch = Math.min(100, total - sent);
    client.submit(Array.from({ length: batch }, () => command));
    client.flush();
  }
}

describe("paused loop growth through the worker host", () => {
  it("applies every kept command after resume when under the cap", () => {
    const { client, sim, events, elapse } = pausedRig();
    client.pause();
    const total = MAX_QUEUED_COMMANDS - 24;
    submitInBatches(client, total, { type: "stop", unitIds: [0] });
    elapse(SIM_STEP_MS * 4);
    expect(sim().log).toHaveLength(0);
    client.resume();
    elapse(SIM_STEP_MS);
    expect(events.filter((e) => e.type === "commandRejected")).toEqual([]);
    expect(sim().log).toHaveLength(total);
    expect(sim().log.every((l) => l.player === 0)).toBe(true);
  });

  it("applies the kept commands and rejects the overflow once after resume", () => {
    const { client, sim, events, elapse } = pausedRig();
    client.pause();
    submitInBatches(client, MAX_QUEUED_COMMANDS + 300, { type: "stop", unitIds: [0] });
    elapse(SIM_STEP_MS * 4);
    expect(events).toEqual([]);
    client.resume();
    elapse(SIM_STEP_MS);
    expect(sim().log).toHaveLength(MAX_QUEUED_COMMANDS);
    expect(events.filter((e) => e.type === "commandRejected")).toEqual([
      { type: "commandRejected", reason: "tooManyCommands", player: 0 },
    ]);
  });

  it("processes commands for a missing unit as rejections, bounded by the cap", () => {
    const { client, events, elapse } = pausedRig();
    client.pause();
    submitInBatches(client, MAX_QUEUED_COMMANDS + 300, { type: "stop", unitIds: [999] });
    elapse(SIM_STEP_MS * 4);
    expect(events).toEqual([]);
    client.resume();
    elapse(SIM_STEP_MS);
    const rejected = events.filter((e) => e.type === "commandRejected");
    expect(rejected).toHaveLength(MAX_QUEUED_COMMANDS + 1);
    expect(rejected.at(-1)).toEqual({
      type: "commandRejected",
      reason: "tooManyCommands",
      player: 0,
    });
    expect(rejected.slice(0, -1).every((e) => e.reason === "unknownUnit")).toBe(true);
  });
});
