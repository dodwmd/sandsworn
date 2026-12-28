import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import { placementAreaOf, type OccupancyView } from "../../src/game/placementArea";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { ghostCells, ghostIsValid } from "../../src/render/ghost";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { canPlaceStructure } from "../../src/sim/placement";
import { Grid } from "../../src/sim/terrain";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const SIZE = 12;
const SLAB = { x0: 2, y0: 2, x1: 8, y1: 7 };
const POWER_SIDE = 2;

function slabLevel(): LevelTerrain {
  const slab = new Uint8Array(SIZE * SIZE);
  for (let y = SLAB.y0; y <= SLAB.y1; y++) {
    for (let x = SLAB.x0; x <= SLAB.x1; x++) slab[y * SIZE + x] = 1;
  }
  return { width: SIZE, height: SIZE, terrain: new Uint8Array(SIZE * SIZE), slab };
}

const level = slabLevel();

function viewOf(rows: Row[]): OccupancyView {
  return {
    snapshot: snapshotOfRows(1, rows),
    shapeOf: createShapeResolver(data),
    unitDefOf: createUnitDefLookup(data),
  };
}

const power = defs.structure("power")?.index ?? -1;
const infantry = defs.unit("infantry")?.index ?? -1;

interface Case {
  readonly name: string;
  readonly at: readonly [number, number];
  readonly size: { w: number; h: number };
  readonly rows: Row[];
}

const powerPlant: Row = { id: 1, x: 4, y: 4, kind: EntityKind.structure, def: power };

const CASES: readonly Case[] = [
  { name: "wholly on slab", at: [3, 3], size: { w: 2, h: 2 }, rows: [] },
  { name: "partly off slab", at: [7, 6], size: { w: 3, h: 2 }, rows: [] },
  { name: "fully on sand", at: [10, 10], size: { w: 1, h: 1 }, rows: [] },
  { name: "past the map edge", at: [11, 6], size: { w: 3, h: 2 }, rows: [] },
  { name: "negative origin", at: [-1, 2], size: { w: 2, h: 2 }, rows: [] },
  { name: "over a structure", at: [3, 3], size: { w: 2, h: 2 }, rows: [powerPlant] },
  { name: "beside a structure", at: [3, 3], size: { w: 1, h: 1 }, rows: [powerPlant] },
  {
    name: "on the tile a unit stands in",
    at: [3, 3],
    size: { w: 1, h: 1 },
    rows: [{ id: 2, x: 3.7, y: 3.7, kind: EntityKind.unit, def: infantry }],
  },
  {
    name: "over a ground unit",
    at: [3, 3],
    size: { w: 2, h: 2 },
    rows: [{ id: 2, x: 3.5, y: 3.2, kind: EntityKind.unit, def: infantry }],
  },
];

function blockedTiles(grid: Grid, rows: Row[]): Set<number> {
  const blocked = new Set<number>();
  for (const row of rows) {
    const side = row.kind === EntityKind.structure ? POWER_SIDE : 1;
    for (let dy = 0; dy < side; dy++) {
      for (let dx = 0; dx < side; dx++) {
        blocked.add(grid.idx(Math.floor(row.x) + dx, Math.floor(row.y) + dy));
      }
    }
  }
  return blocked;
}

function simVerdict(c: Case): boolean {
  const grid = new Grid(SIZE, SIZE);
  grid.slabs.set(level.slab);
  const blocked = blockedTiles(grid, c.rows);
  return canPlaceStructure(grid, { x: c.at[0], y: c.at[1], ...c.size }, (i) => blocked.has(i)).ok;
}

describe("placement area", () => {
  it.each(CASES)("ghost agrees with the sim rules: $name", (c) => {
    const area = placementAreaOf(level, viewOf(c.rows));
    const ghost = ghostIsValid(ghostCells(area, c.size, c.at[0], c.at[1]));
    expect(ghost).toBe(simVerdict(c));
  });

  it("is invalid per cell only where the sim rejects the tile", () => {
    const area = placementAreaOf(level, viewOf([{ ...powerPlant, x: 4, y: 3 }]));
    const cells = ghostCells(area, { w: 3, h: 1 }, 3, 3);
    expect(cells.map((c) => c.valid)).toEqual([true, false, false]);
  });

  it("does not block on a flying unit", () => {
    const flier = [...data.units.values()].find((u) => u.class === "air");
    const index = flier ? (defs.unit(flier.id)?.index ?? -1) : -1;
    expect(index).toBeGreaterThanOrEqual(0);
    const area = placementAreaOf(
      level,
      viewOf([{ id: 3, x: 3, y: 3, kind: EntityKind.unit, def: index }]),
    );
    expect(area.isValid(3, 3)).toBe(true);
  });

  it("reports the map size", () => {
    const area = placementAreaOf(level, viewOf([]));
    expect([area.width, area.height]).toEqual([SIZE, SIZE]);
  });
});
