import { describe, expect, it, vi } from "vitest";
import type { SnapshotMessage } from "../../src/game/protocol";
import { despawnEntity, spawnEntity, type SimEvent } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import { fromInt } from "../../src/sim/fixed";
import { EntityKind } from "../../src/sim/defs";
import { SimHost } from "../../src/worker/host";
import { initMessage, recordingPort } from "./support/workerFixtures";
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
  snapshots(): SnapshotMessage[];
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
  return [shotAt(n % WIDTH, 1), slab(n)];
}

function streams(stepsPerWake: number, totalSteps: number): { events: unknown[]; glint: number[] } {
  const { host, snapshots } = harness(fight);
  for (let done = 0; done < totalSteps; done += stepsPerWake) wake(host, stepsPerWake);
  return {
    events: snapshots().flatMap((s) => s.events),
    glint: snapshots().flatMap((s) => Array.from(s.glint)),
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

  it.each([2, 3, 5])(
    "sends the same events and glint as one snapshot per step with %i steps",
    (k) => {
      const perStep = streams(1, 30);
      expect(perStep.events.length).toBeGreaterThan(0);
      expect(streams(k, 30)).toEqual(perStep);
    },
  );
});
