import { describe, expect, it } from "vitest";
import { createDefLookup } from "../../src/sim/defs";
import { dockChoice } from "../../src/sim/economyDock";
import { economyTables } from "../../src/sim/economyTables";
import { footprintTable } from "../../src/sim/footprints";
import { glintChoice, type Choice } from "../../src/sim/harvestChoice";
import { ReachView } from "../../src/sim/reachView";
import { NO_FLIERS } from "./support/noFliers";
import type { Sim } from "../../src/sim/tick";
import {
  HARVESTER_DEF,
  SPEEDS,
  REFINERY_DEF,
  TABLES,
  TANK_DEF,
  TURRET_DEF,
  makeEconomySim,
  spawnAt,
} from "./helpers/economyFixture";

type Tile = readonly [number, number];

const ENEMY_SEAT = 1;
const DEFS = createDefLookup(TABLES);
const FOOTPRINTS = footprintTable(TABLES, DEFS);

function context(sim: Sim): Parameters<typeof dockChoice>[0] {
  return {
    world: sim.world,
    tables: economyTables(TABLES, DEFS, SPEEDS),
    footprints: FOOTPRINTS,
    view: new ReachView(sim.world, { footprints: FOOTPRINTS, isFlier: NO_FLIERS }, SPEEDS),
  };
}

function dock(sim: Sim, harvester: number, refinery: number, failed: number[] = []): Choice {
  return dockChoice(context(sim), harvester, refinery, failed);
}

function glint(sim: Sim, harvester: number, from: Tile, excluded: number[] = []): Choice {
  const { world, view } = context(sim);
  return glintChoice({ world, view }, harvester, { x: from[0], y: from[1] }, excluded);
}

function ringOf(refinery: Tile): Tile[] {
  const tiles: Tile[] = [];
  for (let y = refinery[1] - 1; y <= refinery[1] + 2; y++) {
    for (let x = refinery[0] - 1; x <= refinery[0] + 3; x++) {
      const inside =
        x >= refinery[0] && x < refinery[0] + 3 && y >= refinery[1] && y < refinery[1] + 2;
      if (!inside) tiles.push([x, y]);
    }
  }
  return tiles;
}

function pocketAround(sim: Sim, [cx, cy]: Tile, def: number): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx !== 0 || dy !== 0) spawnAt(sim, def, ENEMY_SEAT, [cx + dx, cy + dy]);
    }
  }
}

describe("dockChoice", () => {
  it("goes to the nearest free reachable ring tile", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    expect(dock(sim, harvester, refinery)).toEqual({ kind: "go", target: { x: 9, y: 4 } });
  });

  it("skips a failed tile", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    const failed = sim.world.grid.idx(9, 4);
    expect(dock(sim, harvester, refinery, [failed])).toEqual({
      kind: "go",
      target: { x: 9, y: 3 },
    });
  });

  it("skips a ring tile closed in by parked units and takes a reachable one", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    pocketAround(sim, [9, 4], TANK_DEF);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    const choice = dock(sim, harvester, refinery);
    expect(choice.kind).toBe("go");
    expect(choice).not.toEqual({ kind: "go", target: { x: 9, y: 4 } });
  });

  it("does not take a ring tile a moving unit stands on", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const mover = spawnAt(sim, TANK_DEF, 0, [9, 4]);
    sim.world.store.order[mover] = 1;
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    const choice = dock(sim, harvester, refinery);
    expect(choice.kind).toBe("go");
    expect(choice).not.toEqual({ kind: "go", target: { x: 9, y: 4 } });
  });

  it("does not take a ring tile held by a parked unit", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    spawnAt(sim, TANK_DEF, 0, [9, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    const choice = dock(sim, harvester, refinery);
    expect(choice.kind).toBe("go");
    expect(choice).not.toEqual({ kind: "go", target: { x: 9, y: 4 } });
  });

  it("takes a ring tile the harvester itself stands on", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [9, 4]);
    expect(dock(sim, harvester, refinery)).toEqual({ kind: "go", target: { x: 9, y: 4 } });
  });

  it("waits when every ring tile is held by a unit", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    for (const tile of ringOf([10, 4])) spawnAt(sim, TANK_DEF, ENEMY_SEAT, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    expect(dock(sim, harvester, refinery)).toEqual({ kind: "wait" });
  });

  it("waits when the only free tiles are failed ones", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const ring = ringOf([10, 4]);
    for (const tile of ring.slice(1)) spawnAt(sim, TANK_DEF, ENEMY_SEAT, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    const failed = [sim.world.grid.idx(ring[0][0], ring[0][1])];
    expect(dock(sim, harvester, refinery, failed)).toEqual({ kind: "wait" });
  });

  it("waits when parked units wall the harvester off from the refinery", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 4]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 4]);
    pocketAround(sim, [2, 4], TANK_DEF);
    expect(dock(sim, harvester, refinery)).toEqual({ kind: "wait" });
  });

  it("gives up when every ring tile is under a structure", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    for (const tile of [
      [9, 8],
      [11, 8],
      [13, 8],
      [8, 10],
      [13, 10],
      [9, 12],
      [11, 12],
      [13, 12],
    ] as const)
      spawnAt(sim, TURRET_DEF, 0, tile);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(dock(sim, harvester, refinery)).toEqual({ kind: "giveUp" });
  });

  it("gives up when structures wall the harvester off from every ring tile", () => {
    const sim = makeEconomySim({ movement: false });
    const refinery = spawnAt(sim, REFINERY_DEF, 0, [10, 10]);
    for (const x of [7, 9, 11, 13, 15]) {
      spawnAt(sim, TURRET_DEF, 0, [x, 7]);
      spawnAt(sim, TURRET_DEF, 0, [x, 13]);
    }
    for (const y of [9, 11]) {
      spawnAt(sim, TURRET_DEF, 0, [7, y]);
      spawnAt(sim, TURRET_DEF, 0, [15, y]);
    }
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(dock(sim, harvester, refinery)).toEqual({ kind: "giveUp" });
  });
});

describe("glintChoice", () => {
  it("goes to the nearest reachable glint cell", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(5, 5, 10);
    sim.world.grid.setGlint(20, 20, 10);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "go", target: { x: 5, y: 5 } });
  });

  it("measures the distance from the given origin, not the harvester", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(5, 5, 10);
    sim.world.grid.setGlint(20, 20, 10);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [21, 21])).toEqual({ kind: "go", target: { x: 20, y: 20 } });
  });

  it("skips excluded cells", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(5, 5, 10);
    sim.world.grid.setGlint(20, 20, 10);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    const excluded = [sim.world.grid.idx(5, 5)];
    expect(glint(sim, harvester, [2, 2], excluded)).toEqual({
      kind: "go",
      target: { x: 20, y: 20 },
    });
  });

  it("skips a field closed in by parked units and takes a reachable one", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    sim.world.grid.setGlint(20, 20, 10);
    pocketAround(sim, [8, 8], TANK_DEF);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "go", target: { x: 20, y: 20 } });
  });

  it("skips a field walled in by structures and takes a reachable one", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    sim.world.grid.setGlint(20, 20, 10);
    pocketAround(sim, [8, 8], TURRET_DEF);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "go", target: { x: 20, y: 20 } });
  });

  it("waits when the only fields are closed in by parked units", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    pocketAround(sim, [8, 8], TANK_DEF);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "wait" });
  });

  it("waits when the only reachable field was excluded", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    const excluded = [sim.world.grid.idx(8, 8)];
    expect(glint(sim, harvester, [2, 2], excluded)).toEqual({ kind: "wait" });
  });

  it("gives up when the only fields are walled in by structures", () => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    pocketAround(sim, [8, 8], TURRET_DEF);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "giveUp" });
  });

  it("gives up when no glint is left", () => {
    const sim = makeEconomySim({ movement: false });
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "giveUp" });
  });

  it("excludes only the excluded cell, not the rest of its field", () => {
    const sim = makeEconomySim({ movement: false });
    for (const [x, y] of [
      [8, 8],
      [9, 9],
      [10, 10],
    ])
      sim.world.grid.setGlint(x, y, 10);
    sim.world.grid.setGlint(20, 3, 10);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [8, 7]);
    const excluded = [sim.world.grid.idx(8, 8)];
    expect(glint(sim, harvester, [8, 7], excluded)).toEqual({
      kind: "go",
      target: { x: 9, y: 9 },
    });
  });

  it.each([
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ])("reaches a cell closed in on four sides through its diagonal %i,%i", (dx, dy) => {
    const sim = makeEconomySim({ movement: false });
    sim.world.grid.setGlint(8, 8, 10);
    for (const [x, y] of [
      [8, 7],
      [9, 8],
      [8, 9],
      [7, 8],
    ])
      spawnAt(sim, TANK_DEF, 0, [x, y]);
    for (const [ox, oy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      if (ox !== dx || oy !== dy) spawnAt(sim, TANK_DEF, 0, [8 + ox, 8 + oy]);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [2, 2]);
    expect(glint(sim, harvester, [2, 2])).toEqual({ kind: "go", target: { x: 8, y: 8 } });
  });

  it.each([
    [24, 16],
    [16, 24],
  ])("reads cell coordinates on a %i by %i map", (width, height) => {
    const sim = makeEconomySim({ movement: false, size: width, height });
    sim.world.grid.setGlint(width - 2, height - 3, 10);
    const harvester = spawnAt(sim, HARVESTER_DEF, 0, [0, 0]);
    expect(glint(sim, harvester, [0, 0])).toEqual({
      kind: "go",
      target: { x: width - 2, y: height - 3 },
    });
  });
});
