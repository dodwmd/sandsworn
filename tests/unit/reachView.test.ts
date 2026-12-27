import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable } from "../../src/sim/footprints";
import { ReachView } from "../../src/sim/reachView";
import { NO_FLIERS } from "./support/noFliers";
import type { Sim } from "../../src/sim/tick";
import {
  HARVESTER_DEF,
  TABLES,
  TANK_DEF,
  TURRET_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

type Tile = readonly [number, number];

const POCKET_WALL: Tile[] = [
  [5, 4],
  [7, 4],
  [4, 6],
  [7, 6],
  [5, 7],
];

function viewOf(sim: Sim, isFlier: (def: number) => boolean = NO_FLIERS): ReachView {
  return new ReachView(sim.world, {
    footprints: footprintTable(TABLES, createDefLookup(TABLES)),
    isFlier,
  });
}

function point([x, y]: Tile): { x: number; y: number } {
  return { x, y };
}

function reach(sim: Sim, id: number, to: Tile, mode: "now" | "structures"): boolean {
  return viewOf(sim).canReach(id, [point(to)], mode);
}

function sealedByTanks(sim: Sim, [cx, cy]: Tile): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx !== 0 || dy !== 0) spawnAt(sim, TANK_DEF, 0, [cx + dx, cy + dy]);
    }
  }
}

describe("ReachView with the mover's blockers", () => {
  it("reaches an open tile", () => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    expect(reach(sim, id, [10, 6], "now")).toBe(true);
    expect(reach(sim, id, [10, 6], "structures")).toBe(true);
  });

  it("cannot reach a tile enclosed by structures in either mode", () => {
    const sim = makeEconomySim({ movement: false });
    for (const tile of POCKET_WALL) spawnAt(sim, TURRET_DEF, 0, tile);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    expect(reach(sim, id, [6, 6], "now")).toBe(false);
    expect(reach(sim, id, [6, 6], "structures")).toBe(false);
  });

  it("cannot reach a tile enclosed by parked units, but could ignoring units", () => {
    const sim = makeEconomySim({ movement: false });
    sealedByTanks(sim, [10, 10]);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    expect(reach(sim, id, [10, 10], "now")).toBe(false);
    expect(reach(sim, id, [10, 10], "structures")).toBe(true);
  });

  it("is not blocked by a unit that is moving", () => {
    const sim = makeEconomySim({ movement: false });
    sealedByTanks(sim, [10, 10]);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    for (const tank of [...Array(8).keys()]) sim.world.store.order[tank] = 1;
    expect(reach(sim, id, [10, 10], "now")).toBe(true);
  });

  it("treats the tile the harvester stands on as reachable", () => {
    const sim = makeEconomySim({ movement: false });
    sealedByTanks(sim, [10, 10]);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [10, 10]);
    expect(reach(sim, id, [10, 10], "now")).toBe(true);
  });

  it("lets a harvester standing in a gap reach both sides of a wall", () => {
    const sim = makeEconomySim({ movement: false });
    for (let y = 0; y < 24; y++) if (y !== 12) spawnAt(sim, TANK_DEF, 0, [12, y]);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [12, 12]);
    expect(reach(sim, id, [4, 12], "now")).toBe(true);
    expect(reach(sim, id, [20, 12], "now")).toBe(true);
  });

  it("does not let another unit in the gap connect the two sides", () => {
    const sim = makeEconomySim({ movement: false });
    for (let y = 0; y < 24; y++) spawnAt(sim, TANK_DEF, 0, [12, y]);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [4, 12]);
    expect(reach(sim, id, [20, 12], "now")).toBe(false);
  });

  it("is false for tiles off the map and for a harvester off the map", () => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(reach(sim, id, [-1, 5], "now")).toBe(false);
    expect(reach(sim, id, [30, 5], "now")).toBe(false);
    sim.world.store.x[id] = -65536;
    expect(reach(sim, id, [5, 5], "now")).toBe(false);
  });

  it("accepts any of several tiles", () => {
    const sim = makeEconomySim({ movement: false });
    sealedByTanks(sim, [10, 10]);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    const inside = point([10, 10]);
    expect(viewOf(sim).canReach(id, [inside, point([3, 3])], "now")).toBe(true);
    expect(viewOf(sim).canReach(id, [inside], "now")).toBe(false);
    expect(viewOf(sim).canReach(id, [], "now")).toBe(false);
  });

  it.each([
    [20, 6],
    [6, 20],
  ])("works on a %i by %i map", (width, height) => {
    const sim = makeEconomySim({ movement: false, size: width, height });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [0, 0]);
    const far: Tile = [width - 1, height - 1];
    expect(reach(sim, id, far, "now")).toBe(true);
    const wall = width > height ? [10, 0] : [0, 10];
    const length = width > height ? height : width;
    for (let i = 0; i < length; i++) {
      const tile: Tile = width > height ? [wall[0], i] : [i, wall[1]];
      spawnAt(sim, TANK_DEF, 0, tile);
    }
    expect(reach(sim, id, far, "now")).toBe(false);
    expect(reach(sim, id, far, "structures")).toBe(true);
  });

  it("does not squeeze through a diagonal gap between structures", () => {
    const sim = makeEconomySim({ movement: false });
    for (const tile of [
      [8, 6],
      [9, 8],
      [6, 8],
      [7, 9],
      [9, 10],
    ] as const)
      spawnAt(sim, TURRET_DEF, 0, tile);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(reach(sim, id, [8, 8], "structures")).toBe(false);
  });

  it("reflects units that parked after an earlier view was built", () => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    expect(reach(sim, id, [10, 10], "now")).toBe(true);
    sealedByTanks(sim, [10, 10]);
    expect(reach(sim, id, [10, 10], "now")).toBe(false);
  });

  it("does not wrap a harvester on the west edge into the east end of the row above", () => {
    const sim = makeEconomySim({ movement: false, size: 20, height: 12 });
    for (const tile of [
      [18, 3],
      [18, 4],
      [18, 5],
      [19, 3],
      [19, 5],
    ] as const)
      spawnAt(sim, TANK_DEF, 0, tile);
    const id = spawnAt(sim, HARVESTER_DEF, 0, [0, 5]);
    expect(reach(sim, id, [19, 4], "now")).toBe(false);
  });

  it.each([
    [HarvestState.Waiting, true],
    [HarvestState.WaitingForCell, true],
    [HarvestState.ToGlint, false],
  ])("with a harvester in state %i in the only gap, the target is reachable: %s", (state, open) => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    for (const tile of [
      [9, 9],
      [11, 9],
      [9, 10],
      [11, 10],
      [9, 11],
      [10, 11],
      [11, 11],
    ] as const)
      spawnAt(sim, TANK_DEF, 0, tile);
    const gate = spawnAt(sim, HARVESTER_DEF, 0, [10, 9]);
    sim.world.store.state[gate] = state;
    expect(reach(sim, id, [10, 10], "now")).toBe(open);
  });

  it("does not let a structure with a waiting state value open its own tiles", () => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    const turret = spawnAt(sim, TURRET_DEF, 0, [9, 9]);
    sim.world.store.state[turret] = HarvestState.Waiting;
    expect(reach(sim, id, [9, 9], "now")).toBe(false);
  });

  it("lets a flier stand over a tile without blocking it", () => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sealedByTanks(sim, [10, 10]);
    expect(viewOf(sim).canReach(id, [point([10, 10])], "now")).toBe(false);
    const isTank = (def: number): boolean => def === TANK_DEF;
    expect(viewOf(sim, isTank).canReach(id, [point([10, 10])], "now")).toBe(true);
  });

  it("does not treat a unit that is finishing a step after a stop as a wall", () => {
    const sim = makeEconomySim({ movement: false });
    const id = spawnAt(sim, HARVESTER_DEF, 0, [2, 6]);
    sealedByTanks(sim, [10, 10]);
    expect(reach(sim, id, [10, 10], "now")).toBe(false);
    const first = [...sim.world.store.alive()].filter((entity) => entity !== id)[1];
    sim.world.store.stepping[first] = 2;
    sim.world.paths.assign(first, [
      {
        x: Math.floor(sim.world.store.x[first] / 65536),
        y: Math.floor(sim.world.store.y[first] / 65536),
      },
    ]);
    expect(reach(sim, id, [10, 10], "now")).toBe(true);
  });
});
