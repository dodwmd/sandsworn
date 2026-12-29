import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { placementAreaOf } from "../../src/game/placementArea";
import type { InitMessage } from "../../src/game/protocol";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { ghostOf, type PlacementArea } from "../../src/render/ghost";
import { createDefLookup } from "../../src/sim/defs";
import { judgePlacement } from "../../src/sim/placementJudge";
import { placementBoardOf } from "../../src/sim/sceneBoard";
import type { Sim } from "../../src/sim/tick";
import { buildSnapshot } from "../../src/worker/snapshotMessage";
import { createSimFromLevel } from "../../src/worker/simFactory";
import { requireLevel, spawnShipped, withoutWyrms } from "./support/shippedData";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const level = withoutWyrms(requireLevel(data, "level-01"));
const PLAYER = 0;
const ENEMY = 1;
const STRUCTURE = "power";
const SIZE = defs.structure(STRUCTURE)?.def.footprint ?? { w: 0, h: 0 };
const REFINERY = { left: 10, right: 14, top: 79, bottom: 82 };
const WEST_GAP_COLUMN = REFINERY.left;

interface Site {
  readonly name: string;
  readonly at: { x: number; y: number };
  readonly expectReason: string | undefined;
  readonly arrange?: (sim: Sim) => void;
}

function newGame(): Sim {
  const init: InitMessage = {
    type: "init",
    level: level.id,
    factions: ["meridian", "tessarine"],
    seed: 42,
  };
  return createSimFromLevel(init, level);
}

function isRefineryTile(x: number, y: number): boolean {
  return x >= 11 && x <= 13 && y >= 80 && y <= 81;
}

function leaveOnlyTheWestGap(sim: Sim): void {
  for (let y = REFINERY.top; y <= REFINERY.bottom; y++) {
    for (let x = REFINERY.left; x <= REFINERY.right; x++) {
      const isGap = x === WEST_GAP_COLUMN && (y === 80 || y === 81);
      if (!isGap && !isRefineryTile(x, y)) {
        spawnShipped(sim, defs, "emplacement", { owner: PLAYER, x, y });
      }
    }
  }
}

const ENEMY_RING = { left: 16, top: 75, right: 20, bottom: 78 };
const ENEMY_REFINERY = { x: 17, y: 76, w: 3, h: 2 };
const ENEMY_RING_CORNER = { x: 16, y: 75 };

const inside = (
  x: number,
  y: number,
  box: { x: number; y: number; w: number; h: number },
): boolean => x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;

function sealEnemyRefineryExceptCorner(sim: Sim): void {
  for (let y = 70; y <= 74; y++) {
    for (let x = 12; x <= 22; x++) sim.world.grid.setSlab(x, y, true);
  }
  spawnShipped(sim, defs, "refinery", { owner: ENEMY, ...ENEMY_REFINERY });
  for (let y = ENEMY_RING.top; y <= ENEMY_RING.bottom; y++) {
    for (let x = ENEMY_RING.left; x <= ENEMY_RING.right; x++) {
      const spared =
        inside(x, y, ENEMY_REFINERY) || (x === ENEMY_RING_CORNER.x && y === ENEMY_RING_CORNER.y);
      if (!spared) spawnShipped(sim, defs, "emplacement", { owner: ENEMY, x, y });
    }
  }
}

const SITES: readonly Site[] = [
  { name: "valid, open slab", at: { x: 15, y: 76 }, expectReason: undefined },
  {
    name: "overlapping an own structure",
    at: { x: 11, y: 77 },
    expectReason: "blockedByStructure",
  },
  { name: "off the slab", at: { x: 30, y: 30 }, expectReason: "noSlab" },
  { name: "past the map edge", at: { x: 95, y: 95 }, expectReason: "outOfBounds" },
  { name: "negative origin", at: { x: -1, y: 5 }, expectReason: "outOfBounds" },
  {
    name: "sealing the refinery's dock ring",
    at: { x: 9, y: 80 },
    expectReason: "sealsRefinery",
    arrange: leaveOnlyTheWestGap,
  },
  {
    name: "shutting the dock ring of an ENEMY refinery (only the player's own rings count)",
    at: { x: 15, y: 74 },
    expectReason: undefined,
    arrange: sealEnemyRefineryExceptCorner,
  },
  { name: "on a unit", at: { x: 17, y: 78 }, expectReason: "blockedByUnit" },
  {
    name: "on an enemy structure",
    at: { x: 15, y: 76 },
    expectReason: "blockedByStructure",
    arrange: (sim) => {
      spawnShipped(sim, defs, "emplacement", { owner: ENEMY, x: 15, y: 76 });
    },
  },
];

function areaOf(sim: Sim): PlacementArea {
  const { grid } = sim.world;
  const terrain = {
    width: grid.width,
    height: grid.height,
    terrain: grid.terrains,
    slab: grid.slabs,
  };
  const view = {
    snapshot: buildSnapshot(sim, [], PLAYER).message,
    defs,
    unitDefOf: createUnitDefLookup(data),
  };
  return placementAreaOf(terrain, view, PLAYER, STRUCTURE);
}

function ghostVerdict(sim: Sim, at: Site["at"]): { valid: boolean; reason: string | undefined } {
  const ghost = ghostOf(areaOf(sim), SIZE, at.x, at.y);
  return { valid: ghost.cells.every((cell) => cell.valid), reason: ghost.reason };
}

function simRejection(sim: Sim, at: Site["at"]): string | undefined {
  sim.submit({ type: "queueStructure", player: PLAYER, structureId: STRUCTURE }, PLAYER);
  sim.step();
  for (const item of sim.world.production.items) item.ready = true;
  sim.submit({ type: "placeStructure", player: PLAYER, structureId: STRUCTURE, ...at }, PLAYER);
  const rejected = sim
    .step()
    .flatMap((event) => (event.type === "commandRejected" ? [event.reason] : []));
  return rejected.at(0);
}

describe("the shared judge", () => {
  it("lists only on-map tiles as bad when the footprint hangs off the edge", () => {
    const sim = newGame();
    const { grid } = sim.world;
    const board = placementBoardOf({ world: sim.world, defs });
    const verdict = judgePlacement(board, {
      defId: STRUCTURE,
      owner: PLAYER,
      origin: { x: grid.width - 1, y: grid.height - 1 },
      size: SIZE,
    });
    expect(verdict.bad).toEqual([grid.idx(grid.width - 1, grid.height - 1)]);
  });
});

describe("the placement ghost against the real sim", () => {
  it.each(SITES)("agrees with the sim: $name", ({ at, arrange, expectReason }) => {
    const sim = newGame();
    arrange?.(sim);
    const ghost = ghostVerdict(sim, at);
    const rejection = simRejection(sim, at);
    expect(ghost.valid).toBe(rejection === undefined);
    expect(ghost.reason).toBe(expectReason);
    if (rejection !== undefined) {
      expect(rejection).toBe(
        expectReason === "sealsRefinery" ? "blocksRefineryDock" : "invalidTile",
      );
    }
  });

  it("colours only the offending tiles for a partial overlap", () => {
    const { cells } = ghostOf(areaOf(newGame()), SIZE, 12, 77);
    expect(cells.map((cell) => cell.valid)).toEqual([false, true, false, true]);
  });
});
