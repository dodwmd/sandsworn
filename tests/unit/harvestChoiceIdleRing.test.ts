import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable } from "../../src/sim/footprints";
import { HarvestState } from "../../src/sim/harvestState";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import type { Point } from "../../src/sim/pathfinding";
import { ReachView } from "../../src/sim/reachView";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import {
  HARVESTER_DEF,
  TABLES,
  TANK_DEF,
  TURRET_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

type Tile = readonly [number, number];

const FOOTPRINTS = footprintTable(TABLES, createDefLookup(TABLES));
const HARVESTER_AT: Tile = [8, 20];
const NEAR: Tile = [20, 20];
const FAR: Tile = [8, 37];
const RING_40 = 5;
const RING_48 = 6;
const ENEMY = 1;
const GAP = 2;

function point([x, y]: Tile): Point {
  return { x, y };
}

function ringAround([cx, cy]: Tile, radius: number): Tile[] {
  const tiles: Tile[] = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === radius) tiles.push([cx + dx, cy + dy]);
    }
  }
  return tiles;
}

function choose(sim: Sim, harvester: number): Choice {
  const view = new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS });
  return glintChoice({ world: sim.world, view }, harvester, point(HARVESTER_AT), []);
}

function scene(): { sim: Sim; harvester: number } {
  const sim = makeEconomySim({ movement: false, size: 40 });
  sim.world.grid.setGlint(NEAR[0], NEAR[1], 10);
  sim.world.grid.setGlint(FAR[0], FAR[1], 10);
  return { sim, harvester: spawnAt(sim, HARVESTER_DEF, 0, HARVESTER_AT) };
}

function idleRing(sim: Sim, radius: number, owner = 0): Tile[] {
  const tiles = ringAround(NEAR, radius);
  for (const tile of tiles) spawnAt(sim, TANK_DEF, owner, tile);
  return tiles;
}

function ringWithOddOneOut(sim: Sim, spawnOdd: (tile: Tile) => void): void {
  const [odd, ...rest] = ringAround(NEAR, RING_40);
  for (const tile of rest) spawnAt(sim, TANK_DEF, 0, tile);
  spawnOdd(odd);
}

const NEAR_FIELD: Choice = { kind: "go", target: point(NEAR) };
const FAR_FIELD: Choice = { kind: "go", target: point(FAR) };

describe("a glint field ringed by units", () => {
  it.each([
    [40, RING_40],
    [48, RING_48],
  ])("is still chosen with a full ring of %i idle friendly units", (count, radius) => {
    const { sim, harvester } = scene();
    expect(idleRing(sim, radius)).toHaveLength(count);
    expect(choose(sim, harvester)).toEqual(NEAR_FIELD);
  });

  it("is still chosen with a one-tile gap in the ring", () => {
    const { sim, harvester } = scene();
    const tiles = ringAround(NEAR, RING_40);
    for (const tile of tiles.filter((_, index) => index !== GAP)) spawnAt(sim, TANK_DEF, 0, tile);
    expect(choose(sim, harvester)).toEqual(NEAR_FIELD);
  });

  it("is passed over when a mining harvester is in the ring", () => {
    const { sim, harvester } = scene();
    ringWithOddOneOut(sim, (tile) => {
      const working = spawnAt(sim, HARVESTER_DEF, 0, tile);
      sim.world.store.state[working] = HarvestState.Mining;
    });
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when a waiting harvester is in the ring", () => {
    const { sim, harvester } = scene();
    ringWithOddOneOut(sim, (tile) => {
      const waiting = spawnAt(sim, HARVESTER_DEF, 0, tile);
      sim.world.store.state[waiting] = HarvestState.Waiting;
    });
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when a structure is in the ring", () => {
    const { sim, harvester } = scene();
    ringWithOddOneOut(sim, (tile) => spawnAt(sim, TURRET_DEF, 0, tile));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when one enemy unit is in the ring", () => {
    const { sim, harvester } = scene();
    ringWithOddOneOut(sim, (tile) => spawnAt(sim, TANK_DEF, ENEMY, tile));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when the whole ring is enemy units", () => {
    const { sim, harvester } = scene();
    idleRing(sim, RING_40, ENEMY);
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });
});
