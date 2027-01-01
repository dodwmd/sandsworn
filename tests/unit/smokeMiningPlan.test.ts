import { describe, expect, it } from "vitest";
import rules from "../../src/data/rules.json";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { enclosedSandCells, tileCentreCell } from "../smoke/groundGrid.ts";
import {
  harvestersAmong,
  idsByDef,
  interiorTiles,
  learnHarvesterDefs,
  leastGlint,
  loadPlanData,
  lostIds,
  miningBudget,
  nearestField,
  nearestTiles,
  orderDecision,
  type PlanData,
} from "../smoke/miningPlan.ts";

const lookup = createDefLookup(loadGameData(rawGameContent));
const harvesterDef = lookup.unit("harvester")?.index ?? -1;
const otherDef = lookup.unit("lifter")?.index ?? -1;

describe("learnHarvesterDefs", () => {
  it("learns the defs of units whose state is not idle", () => {
    const rows = [
      { id: 1, def: harvesterDef, state: 2 },
      { id: 2, def: otherDef, state: 0 },
    ];
    expect(learnHarvesterDefs([], rows)).toEqual([harvesterDef]);
  });

  it("keeps what it learned when every harvester is idle or gone", () => {
    expect(learnHarvesterDefs([harvesterDef], [])).toEqual([harvesterDef]);
  });

  it("learns nothing while every unit is idle", () => {
    expect(learnHarvesterDefs([], [{ id: 1, def: harvesterDef, state: 0 }])).toEqual([]);
  });
});

describe("harvestersAmong", () => {
  it("names units by def, not by an id that was once a harvester", () => {
    const rows = [
      { id: 3, def: otherDef, state: 0 },
      { id: 4, def: harvesterDef, state: 0 },
    ];
    expect(harvestersAmong(rows, [harvesterDef])).toEqual([4]);
  });
});

describe("orderDecision", () => {
  it("keeps an order while an ordered harvester lives", () => {
    const view = { ordered: [7], harvesters: [7, 9], lost: [] };
    expect(orderDecision(view)).toEqual({ ordered: [7] });
  });

  it("orders the current harvesters when the ordered one was devoured and another arrived", () => {
    const view = { ordered: [7], harvesters: [12], lost: [7] };
    expect(orderDecision(view)).toEqual({ ordered: [12], reorder: [12] });
  });

  it("re-orders a new harvester that reused the id of a lost ordered one", () => {
    const view = { ordered: [7], harvesters: [7], lost: [7] };
    expect(orderDecision(view)).toEqual({ ordered: [7], reorder: [7] });
  });

  it("waits while no harvester is alive", () => {
    expect(orderDecision({ ordered: [7], harvesters: [], lost: [7] })).toEqual({ ordered: [] });
  });

  it("gives the first order to the harvesters already there", () => {
    expect(orderDecision({ ordered: [], harvesters: [4], lost: [] }).reorder).toEqual([4]);
  });
});

describe("lostIds", () => {
  it("names devoured and dead units only", () => {
    const events = [
      { type: "unitDevoured", id: 7 },
      { type: "unitDied", id: 8 },
      { type: "commandRejected" },
      { type: "harvesterDelivered", id: 9 },
    ];
    expect(lostIds(events)).toEqual([7, 8]);
  });
});

describe("tile choice", () => {
  const width = 10;
  const field = Object.fromEntries(
    [1, 2, 3].flatMap((y) => [1, 2, 3].map((x) => [String(y * width + x), 100 + x + y])),
  );

  it("keeps only tiles with glint on all eight sides", () => {
    expect(interiorTiles(field, width).map((t) => t.cell)).toEqual([{ x: 2, y: 2 }]);
  });

  it("does not count a tile whose neighbour was mined out", () => {
    expect(interiorTiles({ ...field, "11": 0 }, width)).toEqual([]);
  });

  it("picks the least glint and the nearest tiles", () => {
    const tiles = [
      { tile: 1, cell: { x: 1, y: 0 }, amount: 50 },
      { tile: 2, cell: { x: 2, y: 0 }, amount: 10 },
      { tile: 9, cell: { x: 9, y: 0 }, amount: 5 },
    ];
    expect(leastGlint(tiles)?.tile).toBe(9);
    expect(nearestTiles(tiles, { x: 0, y: 0 }, 2).map((t) => t.tile)).toEqual([1, 2]);
  });
});

describe("miningBudget", () => {
  const data = loadPlanData();
  const trip = { tileAmount: 200, fromBase: 20, mapDiagonal: 120 };

  it("reads the harvester, refinery and relief numbers from the data", () => {
    const harvester = lookup.unit("harvester")?.def;
    expect(data.capacity).toBe(harvester?.harvest?.capacity);
    expect(data.rate).toBe(harvester?.harvest?.rate);
    expect(data.reliefTicks).toBe(rules.replacementHarvester.intervalTicks);
  });

  it("covers a relief interval", () => {
    expect(miningBudget(data, trip)).toBeGreaterThan(data.reliefTicks);
  });

  it("grows with the glint in the tile and the walk from the base", () => {
    const base = miningBudget(data, trip);
    expect(miningBudget(data, { ...trip, tileAmount: 400 })).toBeGreaterThan(base);
    expect(miningBudget(data, { ...trip, fromBase: 40 })).toBeGreaterThan(base);
  });

  it("grows when the harvester is slower or the refinery unloads slower", () => {
    const slow: PlanData = { ...data, harvesterSpeed: data.harvesterSpeed / 2 };
    const sluggish: PlanData = { ...data, unloadRate: data.unloadRate / 2 };
    expect(miningBudget(slow, trip)).toBeGreaterThan(miningBudget(data, trip));
    expect(miningBudget(sluggish, trip)).toBeGreaterThan(miningBudget(data, trip));
  });
});

describe("probe groups", () => {
  it("groups own unit ids by def so one rejected group cannot sink the rest", () => {
    const rows = [
      { id: 1, def: harvesterDef, state: 0 },
      { id: 2, def: otherDef, state: 0 },
      { id: 3, def: harvesterDef, state: 0 },
    ];
    expect(idsByDef(rows)).toEqual([[1, 3], [2]]);
  });

  it("picks the glint field nearest the base", () => {
    const fields = [
      { x: 48, y: 48 },
      { x: 30, y: 72 },
    ];
    expect(nearestField(fields, { x: 14, y: 80 })).toEqual({ x: 30, y: 72 });
    expect(nearestField([], { x: 14, y: 80 })).toBeUndefined();
  });
});

describe("enclosedSandCells", () => {
  const G = "Glint: 100";
  const S = "Sand";

  it("finds a sand probe with glint on all four sides", () => {
    const grid = [
      [G, G, G],
      [G, S, G],
      [G, G, G],
    ];
    expect(enclosedSandCells(grid)).toEqual([{ row: 1, col: 1 }]);
  });

  it("skips natural sand at the edge of the field", () => {
    const grid = [
      [G, G, S],
      [G, S, S],
      [G, G, S],
    ];
    expect(enclosedSandCells(grid)).toEqual([]);
  });

  it("skips a probe with no glint on one side", () => {
    const grid = [
      [G, null, G],
      [G, S, G],
      [G, G, G],
    ];
    expect(enclosedSandCells(grid)).toEqual([]);
  });

  it("counts glint last seen as glint", () => {
    const grid = [
      ["Glint: 5Last seen", S, "Glint: 5Last seen"],
      [null, G, null],
    ];
    expect(enclosedSandCells(grid)).toEqual([]);
  });
});

describe("tileCentreCell", () => {
  const G = "Glint: 100";
  const S = "Sand";

  it("takes the middle probe of the block, not its blended edge", () => {
    const grid = [
      [G, G, G, G, G],
      [G, S, S, S, G],
      [G, G, G, G, G],
    ];
    expect(tileCentreCell(grid)).toEqual({ row: 1, col: 2 });
  });

  it("follows the largest block when two are enclosed", () => {
    const grid = [
      [G, G, G, G, G, G, G],
      [G, S, G, G, S, S, G],
      [G, G, G, G, G, G, G],
    ];
    expect(tileCentreCell(grid)?.col).toBe(4);
  });

  it("finds nothing when no sand is enclosed", () => {
    expect(tileCentreCell([[G, S]])).toBeUndefined();
  });
});
