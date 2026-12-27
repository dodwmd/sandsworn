import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { economyTables } from "../../src/sim/economyTables";
import { footprintTable } from "../../src/sim/footprints";
import { HoldingSpot } from "../../src/sim/holdingSpot";
import { ReachView } from "../../src/sim/reachView";
import type { Sim } from "../../src/sim/tick";
import {
  HARVESTER_DEF,
  REFINERY_DEF,
  TABLES,
  TANK_DEF,
  TURRET_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

type Tile = readonly [number, number];

const DEFS = createDefLookup(TABLES);
const FOOTPRINTS = footprintTable(TABLES, DEFS);

function spotFor(sim: Sim, harvester: number): { x: number; y: number } | null {
  const view = new ReachView(sim.world, FOOTPRINTS);
  return new HoldingSpot(sim.world, economyTables(TABLES, DEFS), FOOTPRINTS, view).find(harvester);
}

function scene(): Sim {
  return makeEconomySim({ movement: false, size: 40 });
}

function expectSpot(spot: { x: number; y: number } | null): { x: number; y: number } {
  expect(spot).not.toBeNull();
  return spot ?? { x: -1, y: -1 };
}

function chebyshev(a: { x: number; y: number }, b: Tile): number {
  return Math.max(Math.abs(a.x - b[0]), Math.abs(a.y - b[1]));
}

function touchesRefinery(spot: { x: number; y: number }, [x, y]: Tile): boolean {
  return spot.x >= x - 1 && spot.x <= x + 3 && spot.y >= y - 1 && spot.y <= y + 2;
}

describe("a holding spot is off every lane", () => {
  it("stays put when the harvester already stands on an open tile", () => {
    const sim = scene();
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [20, 30]);
    expect(spotFor(sim, harvester)).toBeNull();
  });

  it("leaves a tile that touches the refinery", () => {
    const sim = scene();
    spawnAt(sim, REFINERY_DEF, 0, [18, 18]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [17, 18]);
    const spot = expectSpot(spotFor(sim, harvester));
    expect(touchesRefinery(spot, [18, 18])).toBe(false);
    expect(chebyshev(spot, [17, 18])).toBeLessThanOrEqual(5);
  });

  it("leaves a tile next to a glint cell", () => {
    const sim = scene();
    sim.world.grid.setGlint(10, 10, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [11, 10]);
    expect(chebyshev(expectSpot(spotFor(sim, harvester)), [10, 10])).toBeGreaterThan(1);
  });

  it("leaves a gap in a wall for a tile with open neighbours", () => {
    const sim = scene();
    const gapRows = [0, 2, 4, 6, 8, 10, 12, 14, 16, 19, 21, 23, 25, 27, 29, 31, 33, 35, 37];
    for (const y of gapRows) spawnAt(sim, TURRET_DEF, 0, [14, y]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [14, 18]);
    const spot = expectSpot(spotFor(sim, harvester));
    expect(spot.x < 13 || spot.x > 16).toBe(true);
  });

  it("does not choose a tile held by another unit", () => {
    const sim = scene();
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [10, 10]);
    sim.world.grid.setGlint(10, 11, 100);
    const held: Tile[] = [];
    for (let y = 7; y <= 13; y++)
      for (let x = 7; x <= 13; x++) if (chebyshev({ x: 10, y: 10 }, [x, y]) >= 3) held.push([x, y]);
    for (const tile of held) spawnAt(sim, TANK_DEF, 0, tile);
    const spot = spotFor(sim, harvester);
    expect(held.some(([x, y]) => x === spot?.x && y === spot.y)).toBe(false);
  });

  it("has no spot when glint covers everything in range", () => {
    const sim = scene();
    for (let y = 10; y <= 30; y++)
      for (let x = 10; x <= 30; x++) sim.world.grid.setGlint(x, y, 100);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [20, 20]);
    expect(spotFor(sim, harvester)).toBeNull();
  });
});
