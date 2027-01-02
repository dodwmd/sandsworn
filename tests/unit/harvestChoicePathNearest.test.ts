import { describe, expect, it, vi } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable } from "../../src/sim/footprints";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import type { Point } from "../../src/sim/pathfinding";
import { ReachView } from "../../src/sim/reachView";
import type { Sim } from "../../src/sim/tick";
import { NO_FLIERS } from "./support/noFliers";
import {
  HARVESTER_DEF,
  SPEEDS,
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
  const view = new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS }, SPEEDS);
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

  it("picks by walking distance on open ground", () => {
    const { sim, harvester } = scene();
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: BEHIND_WALL });
  });

  it("goes behind the wall when the open tile has failed", () => {
    const { sim, harvester } = scene();
    wallWithGapAtTheBottom(sim);
    const failed = sim.world.grid.idx(OPEN_GROUND.x, OPEN_GROUND.y);
    expect(choose(sim, harvester, [failed])).toEqual({ kind: "go", target: BEHIND_WALL });
  });

  it("measures the walk to a tile touching the glint, so a glint under a structure still counts", () => {
    const { sim, harvester } = scene();
    const { grid } = sim.world;
    for (const { x, y } of [BEHIND_WALL, OPEN_GROUND]) grid.setGlint(x, y, 0);
    grid.setGlint(5, 6, 10);
    grid.setGlint(1, 9, 10);
    spawnAt(sim, TURRET_DEF, 0, [5, 6]);
    expect(choose(sim, harvester)).toEqual({ kind: "go", target: { x: 5, y: 6 } });
  });

  it("does not search the map when no candidate is left", () => {
    const { sim, harvester } = scene();
    const searched = vi.spyOn(ReachView.prototype, "underStructure");
    const every = [BEHIND_WALL, OPEN_GROUND].map(({ x, y }) => sim.world.grid.idx(x, y));
    expect(choose(sim, harvester, every)).toEqual({ kind: "wait" });
    expect(searched).not.toHaveBeenCalled();
    searched.mockRestore();
  });
});
