import { describe, expect, it } from "vitest";
import type { StructureDef, UnitDef } from "../../src/data/schema";
import { MAX_CARGO, MAX_SUPPLIES, buildEconomyDefs } from "../../src/sim/economyDefs";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  harvestCommand,
  makeEconomySim,
  runTicks,
  spawnAt,
} from "./helpers/economyFixture";

describe("supplies bounds", () => {
  it("saturates at the int range instead of overflowing", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 100);
    sim.world.players[0].supplies = MAX_SUPPLIES - 1;
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    for (let i = 0; i < 80; i++) {
      sim.step();
      expect(sim.world.players[0].supplies).toBeLessThanOrEqual(MAX_SUPPLIES);
      expect(sim.world.players[0].supplies).toBeGreaterThanOrEqual(0);
    }
    expect(sim.world.players[0].supplies).toBe(2147483647);
  });

  it("starts from zero and only ever increases", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 40);
    sim.world.players[0].supplies = 0;
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    spawnAt(sim, REFINERY_DEF, 0, [10, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    let previous = 0;
    for (let i = 0; i < 120; i++) {
      sim.step();
      expect(sim.world.players[0].supplies).toBeGreaterThanOrEqual(previous);
      previous = sim.world.players[0].supplies;
    }
    expect(previous).toBe(40 * CREDITS_PER_UNIT);
  });

  it("keeps a full-capacity load inside the int32 cargo array", () => {
    const sim = makeEconomySim();
    sim.world.grid.setGlint(6, 2, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    sim.submit(harvestCommand([harvester], 6, 2), 0);
    runTicks(sim, 30);
    expect(sim.world.store.cargo[harvester]).toBe(CAPACITY);
  });
});

describe("buildEconomyDefs", () => {
  const unit = (
    id: string,
    harvest?: { capacity: number; rate: number },
  ): Pick<UnitDef, "id" | "class" | "harvest"> => ({
    id,
    class: harvest ? ("harvester" as const) : ("vehicle" as const),
    harvest,
  });
  const structure = (
    id: string,
    refine?: { unloadRate: number; creditsPerUnit: number },
  ): Pick<StructureDef, "id" | "function" | "footprint" | "refine"> => ({
    id,
    function: refine ? ("refinery" as const) : ("turret" as const),
    footprint: { w: 3, h: 2 },
    refine,
  });

  it("indexes units first, then structures, in map order", () => {
    const defs = buildEconomyDefs(
      new Map([
        ["tank", unit("tank")],
        ["hauler", unit("hauler", { capacity: 500, rate: 2 })],
      ]),
      new Map([
        ["gun", structure("gun")],
        ["refinery", structure("refinery", { unloadRate: 7, creditsPerUnit: 2 })],
      ]),
    );
    expect([...defs.harvesters.entries()]).toEqual([[1, { capacity: 500, rate: 2 }]]);
    expect([...defs.refineries.entries()]).toEqual([
      [3, { unloadRate: 7, creditsPerUnit: 2, footprint: { w: 3, h: 2 } }],
    ]);
  });

  it("clamps absurd capacities so cargo cannot wrap", () => {
    const defs = buildEconomyDefs(
      new Map([["hauler", unit("hauler", { capacity: 2 ** 40, rate: 2 ** 40 })]]),
      new Map(),
    );
    expect(defs.harvesters.get(0)).toEqual({ capacity: MAX_CARGO, rate: MAX_CARGO });
  });
});
