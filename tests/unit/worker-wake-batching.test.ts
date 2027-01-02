import { describe, expect, it, vi } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { despawnEntity, spawnEntity, type SimEvent } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import { fromInt } from "../../src/sim/fixed";
import { EntityKind } from "../../src/sim/defs";
import { SimHost } from "../../src/worker/host";
import { initMessage, makeTestSim, recordingPort } from "./support/workerFixtures";
import { SCOUT, withFog } from "./support/fogFixture";

type Script = (stepNumber: number, sim: Sim) => SimEvent[];

const WIDTH = 16;
const OBSERVER = { x: 2, y: 1 };

function slab(order: number): SimEvent {
  return { type: "slabPlaced", player: 0, x: order, y: 0 };
}

function shotAt(x: number, y: number): SimEvent {
  return { type: "unitFired", id: 1, owner: 1, x, y, targetX: x, targetY: y };
}

interface Harness {
  readonly host: SimHost;
  readonly sim: Sim;
  readonly snapshots: () => SnapshotMessage[];
}

function harness(script: Script): Harness {
  const port = recordingPort();
  const { sim, add } = withFog(WIDTH, 4);
  add(0, SCOUT, 1, 1);
  let stepNumber = 0;
  const real = sim.step.bind(sim);
  vi.spyOn(sim, "step").mockImplementation(() => {
    stepNumber++;
    const scripted = script(stepNumber, sim);
    return [...real(), ...scripted];
  });
  const host = new SimHost(port, () => sim);
  host.handle(initMessage);
  return { host, sim, snapshots: () => port.snapshots() };
}

function wake(host: SimHost, steps: number): void {
  for (let i = 0; i < steps; i++) host.step();
  host.publish();
}

function togglingObserver(n: number, sim: Sim): void {
  if (n % 7 === 0) despawnEntity(sim.world, 0);
  if (n % 7 === 3) {
    spawnEntity(sim.world, {
      def: SCOUT,
      kind: EntityKind.unit,
      owner: 0,
      x: fromInt(n % WIDTH),
      y: fromInt(1),
      hp: 10,
    });
  }
}

function fight(n: number, sim: Sim): SimEvent[] {
  togglingObserver(n, sim);
  sim.world.grid.glints[(n * 5) % sim.world.grid.glints.length] = n;
  sim.world.grid.slabs[(n * 3) % sim.world.grid.slabs.length] = 1;
  return [shotAt(n % WIDTH, 1), slab(n)];
}

function streams(
  stepsPerWake: number,
  totalSteps: number,
): {
  events: unknown[];
  glint: number[];
  slabs: number[];
} {
  const { host, snapshots } = harness(fight);
  for (let done = 0; done < totalSteps; done += stepsPerWake) wake(host, stepsPerWake);
  return {
    events: snapshots().flatMap((s) => s.events),
    glint: snapshots().flatMap((s) => Array.from(s.glint)),
    slabs: snapshots().flatMap((s) => Array.from(s.slabs)),
  };
}

describe("a wake of several steps", () => {
  it("delivers each step's own event in step order", () => {
    const { host, snapshots } = harness((n) => [slab(n)]);
    wake(host, 5);
    expect(snapshots().map((s) => s.tick)).toEqual([5]);
    expect(snapshots()[0]?.events).toEqual([1, 2, 3, 4, 5].map(slab));
  });

  it("delivers an event seen at its step exactly once though it is hidden by the wake's end", () => {
    const seen = shotAt(OBSERVER.x, OBSERVER.y);
    const { host, snapshots, sim } = harness((n) => {
      if (n === 3) despawnEntity(sim.world, 0);
      return n === 2 ? [seen] : [];
    });
    wake(host, 3);
    expect(snapshots()[0]?.events).toEqual([seen]);
  });

  it("delivers a glint change seen at its step though the tile is dark by the wake's end", () => {
    const tile = OBSERVER.y * WIDTH + OBSERVER.x;
    const { host, snapshots, sim } = harness((n) => {
      if (n === 2) sim.world.grid.glints[tile] = 7;
      if (n === 3) despawnEntity(sim.world, 0);
      return [];
    });
    wake(host, 3);
    const pairs = Array.from(snapshots()[0]?.glint ?? []);
    expect(pairs[pairs.lastIndexOf(tile) + 1]).toBe(7);
  });

  it("delivers a slab first seen at its step though the tile is dark by the wake's end", () => {
    const tile = OBSERVER.y * WIDTH + OBSERVER.x;
    const { host, snapshots, sim } = harness((n) => {
      if (n === 2) sim.world.grid.slabs[tile] = 1;
      if (n === 3) despawnEntity(sim.world, 0);
      return [];
    });
    wake(host, 3);
    expect(Array.from(snapshots()[0]?.slabs ?? [])).toEqual([tile]);
  });

  it("joins the slab tiles of every step in step order, each once", () => {
    const at = (x: number, y: number): number => y * WIDTH + x;
    const { host, snapshots, sim } = harness((n) => {
      if (n === 2) {
        sim.world.grid.slabs[at(3, 1)] = 1;
        sim.world.grid.slabs[at(2, 1)] = 1;
      }
      if (n === 3) sim.world.grid.slabs[at(2, 2)] = 1;
      return [];
    });
    wake(host, 4);
    expect(Array.from(snapshots()[0]?.slabs ?? [])).toEqual([at(2, 1), at(3, 1), at(2, 2)]);
  });

  it.each([2, 3, 5])(
    "sends the same events, glint and slabs as one snapshot per step with %i steps",
    (k) => {
      const perStep = streams(1, 30);
      expect(perStep.events.length).toBeGreaterThan(0);
      expect(perStep.slabs.length).toBeGreaterThan(0);
      expect(streams(k, 30)).toEqual(perStep);
    },
  );
});

function errors(port: ReturnType<typeof recordingPort>): string[] {
  return port.posted.flatMap(({ message }) => (message.type === "error" ? [message.message] : []));
}

function rig(): { host: SimHost; port: ReturnType<typeof recordingPort>; sims: Sim[] } {
  const port = recordingPort();
  const sims: Sim[] = [];
  const host = new SimHost(port, (init) => {
    const sim = makeTestSim(init);
    sims.push(sim);
    return sim;
  });
  return { host, port, sims };
}

describe("SimHost publishing", () => {
  it("publishes the events of every step since the last snapshot, in order", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    let n = 0;
    vi.spyOn(sims[0], "step").mockImplementation(() => [slab(++n)]);
    host.step();
    host.step();
    host.publish();
    host.step();
    host.publish();
    const [first, second] = port.snapshots();
    expect(first.events).toEqual([slab(1), slab(2)]);
    expect(second.events).toEqual([slab(3)]);
  });

  it("names a snapshot failure and stops publishing", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    host.step();
    vi.spyOn(sims[0], "snapshot").mockImplementation(() => {
      throw new Error("boom");
    });
    host.publish();
    expect(errors(port)).toEqual(["snapshot failed: boom"]);
    host.step();
    host.publish();
    expect(port.snapshots()).toEqual([]);
  });

  it("drops the steps pending before a new init", () => {
    const { host, port, sims } = rig();
    host.handle(initMessage);
    vi.spyOn(sims[0], "step").mockImplementation(() => [slab(1)]);
    host.step();
    host.handle(initMessage);
    host.publish();
    expect(port.snapshots()[0].events).toEqual([]);
  });
});
