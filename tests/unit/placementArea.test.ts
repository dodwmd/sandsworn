import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import { placementAreaOf, type OccupancyView } from "../../src/game/placementArea";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { ghostCells, ghostIsValid } from "../../src/render/ghost";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { fromInt, ONE } from "../../src/sim/fixed";
import { attachCargo, holdCargo } from "../../src/sim/liftCargo";
import { occupiedTiles } from "../../src/sim/occupancy";
import { canPlaceStructure } from "../../src/sim/placement";
import { createWorld, spawnEntity, type World } from "../../src/sim/world";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const SIZE = 12;
const SLAB = { x0: 2, y0: 2, x1: 8, y1: 7 };
const HALF = ONE >> 1;
const PLAYER = { id: 0, factionId: "meridian", supplies: 0, powerProduced: 0, powerUsed: 0 };

interface Body {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly carriedBy?: number;
}

interface Case {
  readonly name: string;
  readonly at: readonly [number, number];
  readonly size: { w: number; h: number };
  readonly bodies: readonly Body[];
}

const flier = [...data.units.values()].find((unit) => unit.class === "air");
if (!flier) throw new Error("shipped data has no flier");

function entryOf(id: string): { index: number; kind: number; hp: number } {
  const structure = defs.structure(id);
  if (structure)
    return { index: structure.index, kind: EntityKind.structure, hp: structure.def.hp };
  const unit = defs.unit(id);
  if (!unit) throw new Error(`no def ${id}`);
  return { index: unit.index, kind: EntityKind.unit, hp: unit.def.hp };
}

function worldWith(bodies: readonly Body[]): World {
  const world = createWorld({
    width: SIZE,
    height: SIZE,
    seed: 1,
    players: [{ ...PLAYER, isAI: false }],
  });
  for (let y = SLAB.y0; y <= SLAB.y1; y++) {
    for (let x = SLAB.x0; x <= SLAB.x1; x++) world.grid.setSlab(x, y, true);
  }
  const ids = bodies.map((body) => {
    const entry = entryOf(body.id);
    const pixel = entry.kind === EntityKind.unit ? HALF : 0;
    const spawn = { def: entry.index, kind: entry.kind, owner: 0, hp: entry.hp };
    return spawnEntity(world, { ...spawn, x: fromInt(body.x) + pixel, y: fromInt(body.y) + pixel });
  });
  bodies.forEach((body, row) => {
    if (body.carriedBy === undefined) return;
    attachCargo(world, ids[body.carriedBy], ids[row]);
    holdCargo(world, ids[body.carriedBy]);
  });
  return world;
}

function rowsOf(world: World): Row[] {
  const { store } = world;
  return [...store.alive()].map((id) => ({
    id,
    x: store.x[id] / ONE,
    y: store.y[id] / ONE,
    owner: store.owner[id],
    kind: store.kind[id],
    def: store.def[id],
  }));
}

function levelOf(world: World): LevelTerrain {
  return {
    width: SIZE,
    height: SIZE,
    terrain: new Uint8Array(SIZE * SIZE),
    slab: world.grid.slabs,
  };
}

function viewOf(world: World): OccupancyView {
  return {
    snapshot: snapshotOfRows(1, rowsOf(world)),
    shapeOf: createShapeResolver(data),
    unitDefOf: createUnitDefLookup(data),
  };
}

function simVerdict(world: World, c: Case): boolean {
  const taken = occupiedTiles(world, defs);
  const footprint = { x: c.at[0], y: c.at[1], ...c.size };
  return canPlaceStructure(world.grid, footprint, (index) => taken.has(index)).ok;
}

const power: Body = { id: "power", x: 4, y: 4 };
const infantry = (x: number, y: number): Body => ({ id: "infantry", x, y });
const lifter = (x: number, y: number): Body => ({ id: flier.id, x, y });

const CASES: readonly Case[] = [
  { name: "wholly on slab", at: [3, 3], size: { w: 2, h: 2 }, bodies: [] },
  { name: "partly off slab", at: [7, 6], size: { w: 3, h: 2 }, bodies: [] },
  { name: "fully on sand", at: [10, 10], size: { w: 1, h: 1 }, bodies: [] },
  { name: "past the map edge", at: [11, 6], size: { w: 3, h: 2 }, bodies: [] },
  { name: "negative origin", at: [-1, 2], size: { w: 2, h: 2 }, bodies: [] },
  { name: "over a structure", at: [3, 3], size: { w: 2, h: 2 }, bodies: [power] },
  { name: "beside a structure", at: [3, 3], size: { w: 1, h: 1 }, bodies: [power] },
  {
    name: "on the tile a unit stands in",
    at: [3, 3],
    size: { w: 1, h: 1 },
    bodies: [infantry(3, 3)],
  },
  { name: "over a ground unit", at: [3, 3], size: { w: 2, h: 2 }, bodies: [infantry(4, 4)] },
  { name: "under a flier", at: [3, 3], size: { w: 1, h: 1 }, bodies: [lifter(3, 3)] },
  {
    name: "under a flier carrying a unit",
    at: [3, 3],
    size: { w: 1, h: 1 },
    bodies: [lifter(3, 3), { id: "harvester", x: 3, y: 3, carriedBy: 0 }],
  },
  {
    name: "beside a flier carrying a unit",
    at: [6, 6],
    size: { w: 1, h: 1 },
    bodies: [lifter(3, 3), { id: "harvester", x: 3, y: 3, carriedBy: 0 }],
  },
];

describe("placement area against the real sim", () => {
  it.each(CASES)("ghost verdict equals the sim's: $name", (c) => {
    const world = worldWith(c.bodies);
    const area = placementAreaOf(levelOf(world), viewOf(world));
    const ghost = ghostIsValid(ghostCells(area, c.size, c.at[0], c.at[1]));
    expect(ghost).toBe(simVerdict(world, c));
  });

  it("is invalid per cell only where the sim rejects the tile", () => {
    const world = worldWith([{ id: "power", x: 4, y: 3 }]);
    const area = placementAreaOf(levelOf(world), viewOf(world));
    const cells = ghostCells(area, { w: 3, h: 1 }, 3, 3);
    expect(cells.map((c) => c.valid)).toEqual([true, false, false]);
  });

  it("shows a tile free when the structure on it is not in the snapshot (fogged)", () => {
    const world = worldWith([power]);
    const hidden = { ...viewOf(world), snapshot: snapshotOfRows(1, []) };
    const area = placementAreaOf(levelOf(world), hidden);
    expect(area.isValid(4, 4)).toBe(true);
    expect(simVerdict(world, CASES[5])).toBe(false);
  });

  it("reports the map size", () => {
    const world = worldWith([]);
    const area = placementAreaOf(levelOf(world), viewOf(world));
    expect([area.width, area.height]).toEqual([SIZE, SIZE]);
  });
});
