import { describe, expect, it } from "vitest";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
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

  it("waits instead of walking to a held tile when the ring is full", () => {
    const { sim, harvester } = crowdedScene(ringTiles());
    sim.world.store.order[harvester] = Order.Move;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Waiting);
    expect(sim.world.store.order[harvester]).toBe(0);
  });

  it("avoids ring tiles lying under another structure", () => {
    const { sim, harvester } = crowdedScene([]);
    spawnAt(sim, TURRET_DEF, 0, [8, 3]);
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([9, 5]);
  });
});

describe("every ring tile is reachable as the single free tile", () => {
  it.each(ringTiles())("targets (%i, %i) when it is the only free one", (x, y) => {
    const others = ringTiles().filter(([rx, ry]) => rx !== x || ry !== y);
    expect(destinationAfterOrder(others)).toEqual([x, y]);
  });
});

describe("ring edge cases", () => {
  it("stays on the map when the refinery touches the west edge", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, [0, 2]);
    const blocked: Tile[] = [
      [0, 1],
      [1, 1],
      [2, 1],
      [3, 1],
      [3, 2],
      [3, 3],
      [0, 4],
      [1, 4],
      [2, 4],
    ];
    for (const tile of blocked) spawnAt(sim, TANK_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [0, 8]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([3, 4]);
    expect(sim.world.store.retries[harvester]).toBe(0);
  });

  it("keeps its own tile when it already stands on the ring", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, REFINERY_TILE);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [13, 6]);
    sim.world.store.cargo[harvester] = CAPACITY;
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual([13, 6]);
  });

  it("keeps the same dock when it is told to harvest again on the way", () => {
    const { sim, harvester } = crowdedScene([]);
    order(sim, [harvester], 0, 0);
    sim.step();
    const first = [sim.world.store.destX[harvester], sim.world.store.destY[harvester]];
    order(sim, [harvester], 0, 0);
    sim.step();
    expect([sim.world.store.destX[harvester], sim.world.store.destY[harvester]]).toEqual(first);
  });

  it("idles with its cargo when structures cover the whole ring", () => {
    const sim = makeEconomySim();
    spawnAt(sim, REFINERY_DEF, 0, REFINERY_TILE);
    const covers: Tile[] = [
      [8, 2],
      [10, 2],
      [12, 2],
      [8, 4],
      [13, 4],
      [8, 6],
      [10, 6],
      [12, 6],
    ];
    for (const tile of covers) spawnAt(sim, TURRET_DEF, 0, tile);
    sim.world.grid.setGlint(2, 2, 1000);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    order(sim, [harvester], 2, 2);
    runTicks(sim, 2);
    expect(stateOf(sim, harvester)).toBe(HarvestState.Mining);
    sim.world.store.cargo[harvester] = CAPACITY;
    sim.step();
    expect(stateOf(sim, harvester)).toBe(HarvestState.Idle);
    expect(cargoOf(sim, harvester)).toBe(CAPACITY);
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
