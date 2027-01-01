import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable } from "../../src/sim/footprints";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import type { Point } from "../../src/sim/pathfinding";
import { ReachView } from "../../src/sim/reachView";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import {
  HARVESTER_DEF,
  TABLES,
  TURRET_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

const FOOTPRINTS = footprintTable(TABLES, createDefLookup(TABLES));
const ORIGIN: Point = { x: 2, y: 6 };
const BEHIND_WALL: Point = { x: 6, y: 6 };
const OPEN_GROUND: Point = { x: 2, y: 14 };
const WALL_COLUMN = 4;
const WALL_LAST_ROW = 13;

function choose(sim: Sim, harvester: number, failed: number[] = []): Choice {
  const view = new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS });
  return glintChoice({ world: sim.world, view }, harvester, ORIGIN, failed);
}

function wallWithGapAtTheBottom(sim: Sim): void {
  for (let y = 0; y <= WALL_LAST_ROW; y++) spawnAt(sim, TURRET_DEF, 0, [WALL_COLUMN, y]);
}

function scene(): { sim: Sim; harvester: number } {
  const sim = makeEconomySim({ movement: false });
  sim.world.grid.setGlint(BEHIND_WALL.x, BEHIND_WALL.y, 10);
  sim.world.grid.setGlint(OPEN_GROUND.x, OPEN_GROUND.y, 10);
  return { sim, harvester: spawnAt(sim, HARVESTER_DEF, 0, [ORIGIN.x, ORIGIN.y]) };
}

describe("the nearest glint is the nearest by walking distance", () => {
  it("prefers open ground over a straight-line nearer tile behind a long wall", () => {
    const { sim, harvester } = scene();
    wallWithGapAtTheBottom(sim);
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: OPEN_GROUND });
  });

  it("takes the straight-line nearer tile once the wall is gone", () => {
    const { sim, harvester } = scene();
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: BEHIND_WALL });
  });

  it("goes behind the wall when the open tile has failed", () => {
    const { sim, harvester } = scene();
    wallWithGapAtTheBottom(sim);
    const failed = sim.world.grid.idx(OPEN_GROUND.x, OPEN_GROUND.y);
    expect(choose(sim, harvester, [failed])).toEqual({ kind: "go", target: BEHIND_WALL });
  });
});
