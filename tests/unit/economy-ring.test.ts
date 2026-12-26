import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import {
  CAPACITY,
  CREDITS_PER_UNIT,
  HARVESTER_DEF,
  REFINERY_DEF,
  TANK_DEF,
  TURRET_DEF,
  cargoOf,
  digest,
  makeEconomySim,
  order,
  runTicks,
  spawnAt,
  stateOf,
  suppliesOf,
} from "./helpers/economyFixture";
import type { Sim } from "../../src/sim/tick";

type Tile = readonly [number, number];

const REFINERY_TILE: Tile = [10, 4];
const SCENARIO_TANKS: Tile[] = [
  [9, 3],
  [10, 3],
  [11, 3],
  [12, 3],
  [9, 4],
  [9, 5],
];

function ringTiles(): Tile[] {
  const [ox, oy] = REFINERY_TILE;
  const tiles: Tile[] = [];
  for (let y = oy - 1; y <= oy + 2; y++) {
    for (let x = ox - 1; x <= ox + 3; x++) {
      const inside = x >= ox && x < ox + 3 && y >= oy && y < oy + 2;
      if (!inside) tiles.push([x, y]);
    }
  }
  return tiles;
}

function crowdedScene(
  tanks: readonly Tile[],
  from: Tile = [2, 2],
): { sim: Sim; harvester: number } {
  const sim = makeEconomySim();
  spawnAt(sim, REFINERY_DEF, 0, REFINERY_TILE);
  for (const tile of tanks) spawnAt(sim, TANK_DEF, 0, tile);
  const harvester = spawnAt(sim, HARVESTER_DEF, 0, from);
  sim.world.store.cargo[harvester] = CAPACITY;
  return { sim, harvester };
}

function destinationAfterOrder(tanks: readonly Tile[]): Tile {
  const { sim, harvester } = crowdedScene(tanks);
  order(sim, [harvester], 0, 0);
  sim.step();
  return [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
}

describe("ring tile target", () => {
  it("heads for the nearest free tile touching the footprint, not the anchor", () => {
    expect(destinationAfterOrder([])).toEqual([9, 3]);
  });

  it("skips ring tiles occupied by other units", () => {
    expect(destinationAfterOrder([[9, 3]])).toEqual([9, 4]);
  });

  it("breaks distance ties by row then column", () => {
    expect(
      destinationAfterOrder([
        [9, 3],
        [9, 4],
        [9, 5],
      ]),
    ).toEqual([10, 3]);
  });

  it("includes the corner tiles of the ring", () => {
    const west = [3, 4, 5, 6].map((y): Tile => [9, y]);
    const top = [10, 11, 12, 13].map((x): Tile => [x, 3]);
    const edge = [13, 4] as const;
    const edgeBelow = [13, 5] as const;
    const bottom = [10, 11, 12].map((x): Tile => [x, 6]);
    expect(destinationAfterOrder([...west, ...top, edge, edgeBelow, ...bottom])).toEqual([13, 6]);
  });

  it("falls back to the nearest ring tile ignoring units when the ring is full", () => {
    expect(destinationAfterOrder(ringTiles())).toEqual([9, 3]);
  });

  it("avoids ring tiles lying under another structure", () => {
    const { sim, harvester } = crowdedScene([]);
    spawnAt(sim, TURRET_DEF, 0, [8, 3]);
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([9, 5]);
  });
});

describe("a refinery crowded by parked tanks", () => {
  it("lets the harvester unload and go back to mining", () => {
    const { sim, harvester } = crowdedScene(SCENARIO_TANKS, [8, 2]);
    sim.world.grid.setGlint(6, 2, 1000);
    order(sim, [harvester]);
    runTicks(sim, 200);
    expect(suppliesOf(sim)).toBeGreaterThanOrEqual(100 + CAPACITY * CREDITS_PER_UNIT);
    expect(stateOf(sim, harvester)).not.toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBeGreaterThan(0);
  });

  it("gives up deterministically with cargo kept when the whole ring is blocked", () => {
    const run = (): { sim: Sim; harvester: number } => {
      const scene = crowdedScene(ringTiles());
      order(scene.sim, [scene.harvester]);
      runTicks(scene.sim, 1500);
      return scene;
    };
    const first = run();
    expect(stateOf(first.sim, first.harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(first.sim, first.harvester)).toBe(CAPACITY);
    expect(digest(run().sim)).toBe(digest(first.sim));
  });
});

describe("harvesters sharing a refinery", () => {
  it("claim distinct dock tiles", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, REFINERY_TILE);
    const starts: Tile[] = [
      [2, 2],
      [2, 3],
      [3, 2],
    ];
    const crew = starts.map((tile) => {
      const id = spawnAt(sim, HARVESTER_DEF, 0, tile);
      sim.world.store.cargo[id] = CAPACITY;
      return id;
    });
    order(sim, crew, 0, 0);
    sim.step();
    const docks = crew.map((id) => `${sim.world.store.destX[id]},${sim.world.store.destY[id]}`);
    expect(new Set(docks).size).toBe(crew.length);
  });
});
