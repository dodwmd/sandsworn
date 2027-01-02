import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { VISIBLE } from "../../src/shared/fogState";
import type { SimEvent } from "../../src/sim/world";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, withEnemyBaseSlabOnly, withoutWyrms } from "../unit/support/shippedData";

const SEED = 5;
const ENEMY = 1;
const RUN_TICKS = 2000;
const FACTORY_BY_TICK = 1200;
const FIRST_VEHICLE_BY_TICK = 1600;
const VEHICLES = ["scout-buggy", "medium-tank"];
const SLAB_REFUSALS = ["notSeen", "notAdjacent", "alreadySlab", "notRock", "invalidTile"];
const level = withoutWyrms(
  withEnemyBaseSlabOnly(requireLevel(loadGameData(rawGameContent), "level-01")),
);
const [humanSlab] = level.startingSlabs;

interface Run {
  readonly sim: Sim;
  readonly laid: { x: number; y: number; tick: number }[];
  readonly unseen: number;
  readonly refusals: SimEvent[];
}

function play(factions: string[]): Run {
  const init = { type: "init", level: level.id, factions, seed: SEED } as const;
  const sim = createSimFromLevel(init, level);
  const laid: Run["laid"] = [];
  const refusals: SimEvent[] = [];
  let unseen = 0;
  let scanned = 0;
  for (let tick = 0; tick < RUN_TICKS; tick++) {
    const before = sim.fog?.snapshotGrid(ENEMY);
    const events = sim.step();
    refusals.push(
      ...events.filter(
        (e) =>
          e.type === "commandRejected" && e.player === ENEMY && SLAB_REFUSALS.includes(e.reason),
      ),
    );
    const log = sim.generatedLog;
    for (; scanned < log.length; scanned++) {
      const { command, tick: at } = log[scanned];
      if (command.type !== "placeSlab") continue;
      laid.push({ x: command.x, y: command.y, tick: at });
      const seen = before?.[command.y * sim.world.grid.width + command.x] === VISIBLE;
      if (!seen) unseen++;
    }
  }
  return { sim, laid, unseen, refusals };
}

function placedAt(sim: Sim, structureId: string): number | undefined {
  return sim.generatedLog.find(
    ({ command }) => command.type === "placeStructure" && command.structureId === structureId,
  )?.tick;
}

function firstVehicleQueuedAt(sim: Sim): number | undefined {
  return sim.generatedLog.find(
    ({ command }) => command.type === "queueUnit" && VEHICLES.includes(command.unitId),
  )?.tick;
}

function inHumanBase(x: number, y: number): boolean {
  const { x: left, y: top, w, h } = humanSlab;
  return x >= left - 1 && x <= left + w && y >= top - 1 && y <= top + h;
}

describe.each([
  ["tessarine", "meridian"],
  ["meridian", "tessarine"],
])("level-01 with a %s player and a %s enemy on a tight starting slab", (...factions) => {
  const run = play(factions);
  const again = play(factions);

  it("lays slab to make room for its vehicle factory and builds it within the budget", () => {
    expect(run.laid.length).toBeGreaterThan(0);
    expect(placedAt(run.sim, "factory")).toBeLessThan(FACTORY_BY_TICK);
  });

  it("fields a vehicle from that factory within the budget", () => {
    expect(firstVehicleQueuedAt(run.sim)).toBeLessThan(FIRST_VEHICLE_BY_TICK);
  });

  it("lays only on tiles it could see, every one accepted", () => {
    expect(run.unseen).toBe(0);
    expect(run.refusals).toEqual([]);
  });

  it("never lays on or next to the human's base", () => {
    expect(run.laid.filter(({ x, y }) => inHumanBase(x, y))).toEqual([]);
  });

  it("lays the same slab, on the same ticks, in a second run", () => {
    expect(again.laid).toEqual(run.laid);
  });
});
