import { beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import type { OccupancyView } from "../../src/game/placementArea";
import { createPlacementControl, type PlacementControl } from "../../src/game/placementControl";
import { createShapeResolver } from "../../src/game/shapeResolver";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import type { GhostCell } from "../../src/render/ghost";
import { PlacementMode } from "../../src/ui/placement";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const SIZE = 10;
const PIXELS_PER_CELL = 10;

function levelWithSlab(): LevelTerrain {
  const slab = new Uint8Array(SIZE * SIZE);
  for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) slab[y * SIZE + x] = 1;
  return { width: SIZE, height: SIZE, terrain: new Uint8Array(SIZE * SIZE), slab };
}

const view: OccupancyView = {
  snapshot: snapshotOfRows(1, []),
  shapeOf: createShapeResolver(data),
  unitDefOf: createUnitDefLookup(data),
};

const cellAt = ({ sx, sy }: { sx: number; sy: number }): { x: number; y: number } | null =>
  sx < 0 || sy < 0
    ? null
    : { x: Math.floor(sx / PIXELS_PER_CELL), y: Math.floor(sy / PIXELS_PER_CELL) };

let mode: PlacementMode;
let control: PlacementControl;
let shown: readonly GhostCell[];
let hidden: number;
const submit = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  shown = [];
  hidden = 0;
  mode = new PlacementMode(0);
  control = createPlacementControl({
    mode,
    level: levelWithSlab(),
    ghost: {
      show: (cells) => {
        shown = cells;
      },
      hide: () => {
        hidden += 1;
      },
    },
    view: () => view,
    cellAt,
    submit,
  });
});

const hoverCell = (x: number, y: number): void => {
  control.hover({ sx: x * PIXELS_PER_CELL + 1, sy: y * PIXELS_PER_CELL + 1 });
};

describe("placement control", () => {
  it("is inactive until a structure is chosen", () => {
    expect(control.active()).toBe(false);
    mode.enterStructure("power", { w: 2, h: 2 });
    expect(control.active()).toBe(true);
  });

  it("draws a ghost from the hovered cell as its top-left corner", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    hoverCell(3, 4);
    control.step();
    expect(shown.map((c) => [c.x, c.y, c.valid])).toEqual([
      [3, 4, true],
      [4, 4, true],
      [3, 5, true],
      [4, 5, true],
    ]);
  });

  it("colours cells off the slab invalid", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    hoverCell(5, 5);
    control.step();
    expect(shown.map((c) => c.valid)).toEqual([true, false, false, false]);
  });

  it("sends exactly one place command on a valid confirm and leaves the mode", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    hoverCell(3, 3);
    control.confirm();
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "placeStructure", player: 0, structureId: "power", x: 3, y: 3 },
    ]);
    expect(control.active()).toBe(false);
  });

  it("sends nothing and stays in the mode when the ghost is invalid", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    hoverCell(5, 5);
    control.confirm();
    expect(submit).not.toHaveBeenCalled();
    expect(control.active()).toBe(true);
  });

  it("sends nothing when confirming before the cursor reached the map", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    control.confirm();
    expect(submit).not.toHaveBeenCalled();
  });

  it("ignores a cursor that is off the map", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    hoverCell(3, 3);
    control.hover({ sx: -5, sy: 4 });
    control.confirm();
    expect(submit).toHaveBeenCalledOnce();
  });

  it("cancels the mode and hides the ghost", () => {
    mode.enterStructure("power", { w: 2, h: 2 });
    hoverCell(3, 3);
    control.step();
    control.cancel();
    control.step();
    expect(control.active()).toBe(false);
    expect(hidden).toBeGreaterThan(0);
    control.confirm();
    expect(submit).not.toHaveBeenCalled();
  });

  it("does nothing without a snapshot", () => {
    const blind = createPlacementControl({
      mode,
      level: levelWithSlab(),
      ghost: { show: vi.fn(), hide: vi.fn() },
      view: () => undefined,
      cellAt,
      submit,
    });
    mode.enterStructure("power", { w: 2, h: 2 });
    blind.hover({ sx: 31, sy: 31 });
    blind.confirm();
    expect(submit).not.toHaveBeenCalled();
  });
});
