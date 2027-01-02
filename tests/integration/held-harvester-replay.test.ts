import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LoggedCommand } from "../../src/sim/commands";
import { createDefLookup } from "../../src/sim/defs";
import { hashWorld } from "../../src/sim/hash";
import { HarvestState } from "../../src/sim/harvestState";
import { Order, Stepping } from "../../src/sim/orderState";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { expectGolden, probeHashes } from "../golden/golden";
import { requireLevel, spawnShipped, withoutWyrms } from "../unit/support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const TICKS = 160;
const STOP_TICK = 20;
const HOLD_TICK = 60;
const RELEASE_TICK = 100;
const HARVEST_TICK = 2;
const PLAYER = 0;
const COMPUTER = 1;
const SEATS = [
  { owner: PLAYER, x: 16, y: 78 },
  { owner: PLAYER, x: 16, y: 80 },
  { owner: COMPUTER, x: 80, y: 16 },
];

function ordersFor(
  ids: readonly number[],
  tick: number,
  type: "stop" | "holdPosition" | "harvest",
): LoggedCommand[] {
  return SEATS.map((seat, index) => {
    const unitIds = [ids[index]];
    const command =
      type === "harvest" ? { type, unitIds, x: seat.x, y: seat.y } : { type, unitIds };
    return { tick, player: seat.owner, command };
  });
}

function scenario(ids: readonly number[]): LoggedCommand[] {
  return [
    ...ordersFor(ids, HARVEST_TICK, "harvest"),
    ...ordersFor(ids, STOP_TICK, "stop"),
    ...ordersFor(ids, HOLD_TICK, "holdPosition"),
    ...ordersFor(ids, RELEASE_TICK, "harvest"),
  ];
}

interface Posture {
  x: number;
  y: number;
  order: number;
  state: number;
  stepping: number;
}

type Trace = Posture[][];

function postureOf(sim: Sim, ids: readonly number[]): Posture[] {
  const { x, y, order, state, stepping } = sim.world.store;
  return ids.map((id) => ({
    x: x[id],
    y: y[id],
    order: order[id],
    state: state[id],
    stepping: stepping[id],
  }));
}

function play(): { sim: Sim; ids: number[]; hashes: string[]; trace: Trace } {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 7 },
    level,
  );
  const ids = SEATS.map((seat) => spawnShipped(sim, defs, "harvester", seat));
  const commands = scenario(ids);
  const hashes: string[] = [];
  const trace: Trace = [];
  for (let tick = 0; tick < TICKS; tick++) {
    for (const entry of commands.filter((candidate) => candidate.tick === tick)) {
      sim.submit(entry.command, entry.player);
    }
    sim.step();
    hashes.push(hashWorld(sim.world));
    trace.push(postureOf(sim, ids));
  }
  return { sim, ids, hashes, trace };
}

function settledTick(trace: Trace): number {
  const standing = (tick: number): boolean =>
    trace[tick].every((posture) => posture.stepping === Stepping.Idle);
  const tick = Array.from(trace.keys()).find(
    (candidate) => candidate >= STOP_TICK && standing(candidate),
  );
  if (tick === undefined) throw new Error("the harvesters never settled after the stop");
  return tick;
}

describe("a held harvester through stop, holdPosition and release", () => {
  const first = play();
  const { trace } = first;
  const settled = settledTick(trace);

  it("is working just before the stop", () => {
    for (const posture of trace[STOP_TICK - 1]) {
      expect(posture.order).not.toBe(Order.Hold);
      expect(posture.state).not.toBe(HarvestState.Idle);
    }
  });

  it("stands still on a later tick than the stop and before the hold command", () => {
    expect(settled).toBeGreaterThan(STOP_TICK);
    expect(settled).toBeLessThan(HOLD_TICK);
  });

  it("is on Order.Hold and not harvesting from the stop until the release", () => {
    for (const postures of trace.slice(STOP_TICK, RELEASE_TICK)) {
      for (const posture of postures) {
        expect(posture.order).toBe(Order.Hold);
        expect(posture.state).toBe(HarvestState.Idle);
      }
    }
  });

  it("stays where it settled until the release", () => {
    for (const postures of trace.slice(settled, RELEASE_TICK)) {
      expect(postures).toEqual(trace[settled]);
    }
  });

  it("works again from the release", () => {
    for (const posture of trace[RELEASE_TICK]) {
      expect(posture.order).not.toBe(Order.Hold);
      expect(posture.state).not.toBe(HarvestState.Idle);
    }
    expect(first.ids.map((id) => first.sim.world.store.order[id])).not.toContain(Order.Hold);
  });

  it("replays to identical per-tick hashes", () => {
    expect(play().hashes).toEqual(first.hashes);
  });

  it("matches the pinned golden hashes", () => {
    const probes = [STOP_TICK + 1, HOLD_TICK + 1, RELEASE_TICK - 1, TICKS - 1];
    expectGolden("held-harvester.replay", probeHashes(first.hashes, probes));
  });
});
