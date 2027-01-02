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
const RIVAL_AT: Tile = [9, 21];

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

function viewOf(sim: Sim): ReachView {
  return new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS });
}

function choose(sim: Sim, harvester: number, view = viewOf(sim)): Choice {
  return glintChoice({ world: sim.world, view }, harvester, point(HARVESTER_AT), []);
}

function scene(): { sim: Sim; harvester: number } {
  const sim = makeEconomySim({ movement: false, size: 40 });
  sim.world.grid.setGlint(NEAR[0], NEAR[1], 10);
  sim.world.grid.setGlint(FAR[0], FAR[1], 10);
  return { sim, harvester: spawnAt(sim, HARVESTER_DEF, 0, HARVESTER_AT) };
}

function ringOf(sim: Sim, radius: number, spawn: (tile: Tile) => void): Tile[] {
  const tiles = ringAround(NEAR, radius);
  tiles.forEach(spawn);
  return tiles;
}

function idleRing(sim: Sim, radius: number): Tile[] {
  return ringOf(sim, radius, (tile) => spawnAt(sim, TANK_DEF, 0, tile));
}

function workingHarvester(sim: Sim, state: number): (tile: Tile) => void {
  return (tile) => {
    sim.world.store.state[spawnAt(sim, HARVESTER_DEF, 0, tile)] = state;
  };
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

  it("is passed over when the ring is mining harvesters", () => {
    const { sim, harvester } = scene();
    ringOf(sim, RING_40, workingHarvester(sim, HarvestState.Mining));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when the ring is waiting harvesters", () => {
    const { sim, harvester } = scene();
    ringOf(sim, RING_40, workingHarvester(sim, HarvestState.Waiting));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when the ring is structures", () => {
    const { sim, harvester } = scene();
    ringOf(sim, RING_40, (tile) => spawnAt(sim, TURRET_DEF, 0, tile));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is passed over when the ring is enemy units", () => {
    const { sim, harvester } = scene();
    ringOf(sim, RING_40, (tile) => spawnAt(sim, TANK_DEF, ENEMY, tile));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it.each([
    ["a mining harvester", (sim: Sim) => workingHarvester(sim, HarvestState.Mining)],
    ["a structure", (sim: Sim) => (tile: Tile) => spawnAt(sim, TURRET_DEF, 0, tile)],
    ["an enemy unit", (sim: Sim) => (tile: Tile) => spawnAt(sim, TANK_DEF, ENEMY, tile)],
  ])("is passed over when an inner ring of %s sits inside idle friendly units", (_name, make) => {
    const { sim, harvester } = scene();
    idleRing(sim, RING_40);
    ringOf(sim, 1, make(sim));
    expect(choose(sim, harvester)).toEqual(FAR_FIELD);
  });

  it("is judged per seat when one view answers two seats", () => {
    const { sim, harvester } = scene();
    const rival = spawnAt(sim, HARVESTER_DEF, ENEMY, RIVAL_AT);
    idleRing(sim, RING_40);
    const view = viewOf(sim);
    expect(choose(sim, harvester, view)).toEqual(NEAR_FIELD);
    expect(choose(sim, rival, view)).toEqual(FAR_FIELD);
    expect(choose(sim, harvester, view)).toEqual(NEAR_FIELD);
  });
});
