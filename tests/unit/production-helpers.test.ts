import { describe, expect, it } from "vitest";
import { EntityKind } from "../../src/sim/defs";
import { occupiedTiles } from "../../src/sim/occupancy";
import { modifierOf, owedAt, scaled } from "../../src/sim/production-math";
import type { QueueItem } from "../../src/sim/production-state";
import { spawnEntity } from "../../src/sim/world";
import { addStructure, DEFS, makeProduction } from "./support/productionFixture";

const item = (cost: number, total: number): QueueItem => ({
  id: 0,
  player: 0,
  producerId: -1,
  index: 0,
  cost,
  total,
  hp: 1,
  buildSpeed: 1000,
  progress: 0,
  spent: 0,
  ready: false,
});

describe("production math", () => {
  it("scales per-mille and rounds down", () => {
    expect(scaled(999, 500)).toBe(499);
    expect(scaled(1000, 1000)).toBe(1000);
  });

  it("treats a missing faction modifier as the baseline", () => {
    const faction = DEFS.faction("red");
    if (!faction) throw new Error("red");
    expect(modifierOf({ ...faction, modifiers: {} }, "buildSpeed")).toBe(1000);
    expect(modifierOf({ ...faction, modifiers: { buildSpeed: 700 } }, "buildSpeed")).toBe(700);
  });

  it("owes the cost in proportion to progress, all of it at once for zero time", () => {
    expect(owedAt(item(100, 10000), 2500)).toBe(25);
    expect(owedAt(item(100, 10000), 10000)).toBe(100);
    expect(owedAt(item(100, 0), 0)).toBe(100);
  });
});

describe("occupiedTiles", () => {
  it("covers whole structure footprints and single unit tiles", () => {
    const sim = makeProduction();
    addStructure(sim, "plant", 0, [2, 3]);
    spawnEntity(sim.world, { def: 0, kind: EntityKind.unit, owner: 0, x: 9, y: 9, hp: 1 });
    const tiles = occupiedTiles(sim.world, DEFS);
    const { grid } = sim.world;
    expect([...tiles].sort((a, b) => a - b)).toEqual(
      [grid.idx(2, 3), grid.idx(3, 3), grid.idx(2, 4), grid.idx(3, 4), grid.idx(9, 9)].sort(
        (a, b) => a - b,
      ),
    );
  });

  it("clips footprints that hang over the map edge and ignores unknown definitions", () => {
    const sim = makeProduction();
    addStructure(sim, "plant", 0, [23, 23]);
    spawnEntity(sim.world, { def: 999, kind: EntityKind.structure, owner: 0, x: 1, y: 1, hp: 1 });
    expect(occupiedTiles(sim.world, DEFS).size).toBe(1);
  });
});

describe("production handler", () => {
  it("rejects a command from a player the world does not know", () => {
    const sim = makeProduction();
    const [handler] = sim.handlers;
    const command = { type: "queueStructure", player: 9, structureId: "plant" } as const;
    expect(handler(sim.world, 9, command)).toBe("wrongOwner");
  });

  it("ignores commands it does not own", () => {
    const sim = makeProduction();
    const [handler] = sim.handlers;
    expect(handler(sim.world, 0, { type: "stop", unitIds: [0] })).toBeNull();
  });
});
