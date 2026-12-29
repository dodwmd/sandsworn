import { beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import { createPlacementControl, type PlacementControl } from "../../src/game/placementControl";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { createDefLookup } from "../../src/sim/defs";
import { PlacementMode } from "../../src/ui/placement";
import { levelWithSlab, over, PIXELS_PER_CELL, type Pixel } from "./support/placementRig";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const SLAB_COST = 20;

let supplies = 1000;
let mode: PlacementMode;
let control: PlacementControl;
const submit = vi.fn();
const showLabel = vi.fn<(text: string, point: Pixel) => void>();

beforeEach(() => {
  vi.resetAllMocks();
  supplies = 1000;
  mode = new PlacementMode(0);
  control = createPlacementControl({
    mode,
    level: levelWithSlab(),
    slabCost: SLAB_COST,
    ghost: { show: vi.fn(), hide: vi.fn() },
    label: { show: showLabel, hide: vi.fn() },
    view: () => ({
      snapshot: { ...snapshotOfRows(1, []), hud: { ...EMPTY_HUD, supplies } },
      defs,
      unitDefOf: createUnitDefLookup(data),
    }),
    cellAt: ({ sx, sy }) => ({
      x: Math.floor(sx / PIXELS_PER_CELL),
      y: Math.floor(sy / PIXELS_PER_CELL),
    }),
    submit,
  });
});

const hoverCell = (x: number, y: number): void => {
  control.hover(over(x, y));
};
const slabCommands = (): unknown[] => submit.mock.calls.map((call: unknown[][]) => call[0][0]);
const placeSlabAt = (x: number, y: number): unknown => ({ type: "placeSlab", player: 0, x, y });
const startPainting = (): void => {
  mode.enterSlab();
  hoverCell(6, 3);
};

describe("slab painting", () => {
  it("lays one slab per tile along the drag, each touching the one before", () => {
    startPainting();
    control.drag(over(6, 3));
    control.drag(over(8, 3));
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3), placeSlabAt(8, 3)]);
  });

  it("fills the cells a fast drag skipped over", () => {
    startPainting();
    control.drag(over(6, 3));
    control.drag(over(6, 6));
    expect(slabCommands()).toEqual([
      placeSlabAt(6, 3),
      placeSlabAt(6, 4),
      placeSlabAt(6, 5),
      placeSlabAt(6, 6),
    ]);
  });

  it("does not lay the same tile twice when the cursor lingers or doubles back", () => {
    startPainting();
    control.drag(over(6, 3));
    control.drag(over(7, 3));
    control.drag(over(6, 3));
    control.drag(over(7, 3));
    control.confirm(over(7, 3));
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3)]);
  });

  it("stops laying tiles when the glint runs out", () => {
    supplies = SLAB_COST * 2;
    startPainting();
    control.drag(over(6, 3));
    control.drag(over(9, 3));
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3)]);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Not enough glint", over(9, 3));
  });

  it("keeps counting tiles still in flight when a second stroke starts", () => {
    supplies = SLAB_COST * 2;
    startPainting();
    control.drag(over(6, 3));
    control.drag(over(7, 3));
    control.confirm(over(7, 3));
    hoverCell(8, 3);
    control.confirm(over(8, 3));
    expect(slabCommands()).toHaveLength(2);
  });

  it("reads out the cost of the tiles painted so far", () => {
    startPainting();
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Concrete slab: 20 glint", over(6, 3));
    control.drag(over(6, 3));
    control.drag(over(8, 3));
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("3 slab tiles: 60 glint", over(8, 3));
  });

  it("refuses a tile that does not touch concrete and says so", () => {
    mode.enterSlab();
    hoverCell(8, 8);
    control.drag(over(8, 8));
    control.step();
    expect(slabCommands()).toEqual([]);
    expect(showLabel).toHaveBeenLastCalledWith("Slabs must touch existing concrete", over(8, 8));
  });

  it("ends the stroke on release so the next one starts fresh", () => {
    startPainting();
    control.drag(over(6, 3));
    control.drag(over(7, 3));
    control.confirm(over(7, 3));
    hoverCell(8, 3);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Concrete slab: 20 glint", over(8, 3));
  });
});
