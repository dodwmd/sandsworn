import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { fromInt, toInt } from "../../src/sim/fixed";
import { installGameSystems } from "../../src/sim/gameSystems";
import type { Terrain } from "../../src/sim/terrain";
import { Sim } from "../../src/sim/tick";
import { createWorld } from "../../src/sim/world";
import { shippedSpeed } from "./support/orderFixture";
import { requireLevel, spawnShipped } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const SIZE = 32;

function game(): Sim {
  const tiles = Array.from({ length: SIZE * SIZE }, (): Terrain => "rock");
  const players = [
    { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0, isAI: false },
  ];
  const sim = new Sim(createWorld({ width: SIZE, height: SIZE, seed: 7, players, tiles }));
  installGameSystems(sim, data, requireLevel(data, "level-01"));
  return sim;
}

function run(sim: Sim, ticks: number): void {
  for (let tick = 0; tick < ticks; tick++) sim.step();
}

function cellOf(sim: Sim, id: number): number[] {
  return [toInt(sim.world.store.x[id]), toInt(sim.world.store.y[id])];
}

interface Pair {
  lifter: number;
  cargo: number;
}

function carrying(sim: Sim, lifterFirst: boolean): Pair {
  const place = { owner: 0, x: 6, y: 6 };
  const lifterAt = (): number => spawnShipped(sim, defs, "lifter", place);
  const cargoAt = (): number => spawnShipped(sim, defs, "harvester", place);
  if (lifterFirst) return { lifter: lifterAt(), cargo: cargoAt() };
  const cargo = cargoAt();
  return { lifter: lifterAt(), cargo };
}

describe("fliers through installGameSystems", () => {
  it("a hovering lifter does not block a harvester ordered onto its tile", () => {
    const sim = game();
    spawnShipped(sim, defs, "lifter", { owner: 0, x: 10, y: 4 });
    const harvester = spawnShipped(sim, defs, "harvester", { owner: 0, x: 4, y: 4 });
    sim.submit({ type: "move", unitIds: [harvester], x: 10, y: 4 }, 0);
    run(sim, 300);
    expect(cellOf(sim, harvester)).toEqual([10, 4]);
  });

  it("a lifter's move advances exactly its speed per tick", () => {
    const sim = game();
    const lifter = spawnShipped(sim, defs, "lifter", { owner: 0, x: 2, y: 4 });
    sim.submit({ type: "move", unitIds: [lifter], x: 20, y: 4 }, 0);
    sim.step();
    expect(sim.world.store.x[lifter] - fromInt(2)).toBe(shippedSpeed("lifter"));
  });

  it.each([
    ["lower", true],
    ["higher", false],
  ])("drop then move with the lifter at the %s id moves both", (_label, lifterFirst) => {
    const sim = game();
    const { lifter, cargo } = carrying(sim, lifterFirst);
    sim.submit({ type: "liftPickup", lifterId: lifter, targetId: cargo }, 0);
    sim.step();
    sim.submit({ type: "liftDrop", lifterId: lifter, x: 6, y: 6 }, 0);
    sim.step();
    sim.submit({ type: "move", unitIds: [cargo], x: 6, y: 12 }, 0);
    sim.submit({ type: "move", unitIds: [lifter], x: 16, y: 6 }, 0);
    run(sim, 400);
    expect(cellOf(sim, cargo)).toEqual([6, 12]);
    expect(cellOf(sim, lifter)).toEqual([16, 6]);
  });
});
