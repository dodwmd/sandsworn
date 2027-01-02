import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createDefLookup } from "../../src/sim/defs";
import { footprintTable, type Footprint } from "../../src/sim/footprints";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import { defSpeedTable } from "../../src/sim/unitSpeeds";
import { ReachView } from "../../src/sim/reachView";
import type { Point } from "../../src/sim/pathfinding";
import type { Sim } from "../../src/sim/tick";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { NO_FLIERS } from "./support/noFliers";
import { requireLevel, spawnShipped, withoutWyrms } from "./support/shippedData";
import {
  HARVESTER_DEF,
  SPEEDS,
  TABLES,
  TURRET_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = {
  ...withoutWyrms(requireLevel(data, "level-01")),
  startingUnits: { player: [], enemy: [] },
};
const [{ x: FIELD_X, y: FIELD_Y }] = level.glintFields;
const LEVEL_FOOTPRINTS = footprintTable(data, defs);
const LEVEL_SPEEDS = defSpeedTable(data, defs);
const SMALL_FOOTPRINTS = footprintTable(TABLES, createDefLookup(TABLES));

interface Setting {
  readonly sim: Sim;
  readonly footprints: readonly Footprint[];
  readonly speeds: Int32Array;
  readonly harvester: number;
}

function choose(
  { sim, footprints, speeds, harvester }: Setting,
  from: Point,
  failed: number[],
): Choice {
  const view = new ReachView(sim.world, { footprints, isFlier: NO_FLIERS }, speeds);
  return glintChoice({ world: sim.world, view }, harvester, from, failed);
}

function nearestGlint(sim: Sim, from: Point, skip: ReadonlySet<number>): Point {
  const { grid } = sim.world;
  let best: Point = { x: -1, y: -1 };
  let bestDistance = Infinity;
  for (let index = 0; index < grid.glints.length; index++) {
    if (grid.glints[index] <= 0 || skip.has(index)) continue;
    const cell = { x: index % grid.width, y: Math.floor(index / grid.width) };
    const distance = (cell.x - from.x) ** 2 + (cell.y - from.y) ** 2;
    if (distance < bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

function levelScene(): { sim: Sim; harvester: number; from: Point } {
  const sim = createSimFromLevel(
    { type: "init", level: level.id, factions: ["meridian", "tessarine"], seed: 42 },
    level,
  );
  const from = { x: FIELD_X - 6, y: FIELD_Y + 1 };
  const harvester = spawnShipped(sim, defs, "harvester", { owner: 0, ...from });
  return { sim, harvester, from };
}

function levelChoice(scene: ReturnType<typeof levelScene>, failed: number[]): Choice {
  return choose(
    { ...scene, footprints: LEVEL_FOOTPRINTS, speeds: LEVEL_SPEEDS },
    scene.from,
    failed,
  );
}

describe("a failed glint tile on level-01", () => {
  it("sends the harvester to the next nearest tile of the same field", () => {
    const scene = levelScene();
    const first = nearestGlint(scene.sim, scene.from, new Set());
    const failed = scene.sim.world.grid.idx(first.x, first.y);
    const expected = nearestGlint(scene.sim, scene.from, new Set([failed]));
    expect(levelChoice(scene, [failed])).toEqual({ kind: "go", target: expected });
    expect(Math.hypot(expected.x - first.x, expected.y - first.y)).toBeLessThan(3);
  });

  it("mines down the nearest tiles in order, always taking the nearest reachable one", () => {
    const scene = levelScene();
    for (let step = 0; step < 25; step++) {
      const expected = nearestGlint(scene.sim, scene.from, new Set());
      expect(levelChoice(scene, [])).toEqual({ kind: "go", target: expected });
      scene.sim.world.grid.setGlint(expected.x, expected.y, 0);
    }
  });

  it("skips only the failed tiles while others of the field remain", () => {
    const scene = levelScene();
    const skip = new Set<number>();
    for (let step = 0; step < 3; step++) {
      const cell = nearestGlint(scene.sim, scene.from, skip);
      skip.add(scene.sim.world.grid.idx(cell.x, cell.y));
    }
    const expected = nearestGlint(scene.sim, scene.from, skip);
    expect(levelChoice(scene, [...skip])).toEqual({ kind: "go", target: expected });
  });
});

describe("a failed glint tile in a small world", () => {
  const ORIGIN = { x: 2, y: 6 };

  function fieldOfThree(): { sim: Sim; harvester: number } {
    const sim = makeEconomySim({ movement: false });
    for (const [x, y] of [
      [6, 6],
      [7, 6],
      [8, 6],
    ])
      sim.world.grid.setGlint(x, y, 10);
    sim.world.grid.setGlint(20, 20, 10);
    return { sim, harvester: spawnAt(sim, HARVESTER_DEF, 0, [ORIGIN.x, ORIGIN.y]) };
  }

  function chooseWithFailed(tiles: number[][], target?: Point): Choice {
    const { sim, harvester } = fieldOfThree();
    const failed = tiles.map(([x, y]) => sim.world.grid.idx(x, y));
    const choice = choose(
      { sim, footprints: SMALL_FOOTPRINTS, speeds: SPEEDS, harvester },
      ORIGIN,
      failed,
    );
    if (target) expect(choice).toEqual({ kind: "go", target });
    return choice;
  }

  it("goes to the next tile of the same field, not the far field", () => {
    chooseWithFailed([[6, 6]], { x: 7, y: 6 });
  });

  it("goes past two failed tiles to the last tile of the field", () => {
    chooseWithFailed(
      [
        [6, 6],
        [7, 6],
      ],
      { x: 8, y: 6 },
    );
  });

  it("goes to the far field only when every tile of the near field has failed", () => {
    chooseWithFailed(
      [
        [6, 6],
        [7, 6],
        [8, 6],
      ],
      { x: 20, y: 20 },
    );
  });

  it("waits when every reachable tile has failed", () => {
    const choice = chooseWithFailed([
      [6, 6],
      [7, 6],
      [8, 6],
      [20, 20],
    ]);
    expect(choice).toEqual({ kind: "wait" });
  });

  it("gives up when the field is walled in by structures", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    for (const [x, y] of [
      [7, 7],
      [8, 7],
      [9, 7],
      [7, 8],
      [9, 8],
      [7, 9],
      [8, 9],
      [9, 9],
    ])
      spawnAt(sim, TURRET_DEF, 0, [x, y]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(
      choose({ sim, footprints: SMALL_FOOTPRINTS, speeds: SPEEDS, harvester }, { x: 2, y: 2 }, []),
    ).toEqual({
      kind: "giveUp",
    });
  });
});
