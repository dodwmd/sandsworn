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
    cellAt: ({ sx, sy }) =>
      sx < 0 || sy < 0
        ? null
        : { x: Math.floor(sx / PIXELS_PER_CELL), y: Math.floor(sy / PIXELS_PER_CELL) },
    submit,
  });
});

type Spot = readonly [number, number];

const hoverCell = (x: number, y: number): void => {
  control.hover(over(x, y));
};
const slabCommands = (): unknown[] => submit.mock.calls.map((call: unknown[][]) => call[0][0]);
const placeSlabAt = (x: number, y: number): unknown => ({ type: "placeSlab", player: 0, x, y });

function press(at: Spot): void {
  hoverCell(...at);
  control.press(over(...at));
}

function moveTo(...spots: Spot[]): void {
  for (const at of spots) {
    hoverCell(...at);
    control.drag(over(...at), true);
  }
}

function moveOffCanvas(...spots: Spot[]): void {
  for (const at of spots) control.drag(over(...at), false);
}

function release(at: Spot): void {
  hoverCell(...at);
  control.confirm(over(...at), true);
}

function stroke(from: Spot, ...through: Spot[]): void {
  press(from);
  moveTo(...through);
  release(through.at(-1) ?? from);
}

describe("slab painting in the browser's event order", () => {
  beforeEach(() => {
    mode.enterSlab();
  });

  it("lays the pressed tile and one slab per tile along the drag, each touching the one before", () => {
    press([6, 3]);
    moveTo([7, 3], [8, 3]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3), placeSlabAt(8, 3)]);
  });

  it("starts from the pressed tile even when the first move jumps far", () => {
    stroke([6, 3], [6, 7]);
    expect(slabCommands()).toEqual([
      placeSlabAt(6, 3),
      placeSlabAt(6, 4),
      placeSlabAt(6, 5),
      placeSlabAt(6, 6),
      placeSlabAt(6, 7),
    ]);
  });

  it("fills the cells a fast drag skipped over", () => {
    press([6, 3]);
    moveTo([6, 4]);
    moveTo([6, 7]);
    expect(slabCommands()).toHaveLength(5);
  });

  it("does not lay the same tile twice when the cursor lingers or doubles back", () => {
    stroke([6, 3], [7, 3], [6, 3], [7, 3]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3)]);
  });

  it("fills the tiles up to the release point when the release lands past the last drag", () => {
    press([6, 3]);
    moveTo([7, 3]);
    release([9, 3]);
    expect(slabCommands()).toEqual([
      placeSlabAt(6, 3),
      placeSlabAt(7, 3),
      placeSlabAt(8, 3),
      placeSlabAt(9, 3),
    ]);
  });

  it("lays a single tile on a plain click", () => {
    stroke([6, 3]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 3)]);
  });

  it("keeps the stroke going, lays nothing more and says why when the glint runs out", () => {
    supplies = SLAB_COST * 2;
    press([6, 3]);
    moveTo([7, 3], [8, 3], [9, 3]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3)]);
    expect(mode.stroke).toBeDefined();
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Not enough glint", over(9, 3));
  });

  it("keeps counting tiles still in flight when a second stroke starts", () => {
    supplies = SLAB_COST * 2;
    stroke([6, 3], [7, 3]);
    stroke([8, 3]);
    expect(slabCommands()).toHaveLength(2);
  });

  it("reads out the cost of the tiles painted so far", () => {
    hoverCell(6, 3);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Concrete slab: 20 glint", over(6, 3));
    press([6, 3]);
    moveTo([7, 3], [8, 3]);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("3 slab tiles: 60 glint", over(8, 3));
  });

  it("refuses a tile that does not touch concrete and says so", () => {
    press([8, 8]);
    moveTo([8, 8]);
    control.step();
    expect(slabCommands()).toEqual([]);
    expect(showLabel).toHaveBeenLastCalledWith("Slabs must touch existing concrete", over(8, 8));
  });

  it("ends the stroke on release so the next one starts fresh", () => {
    stroke([6, 3], [7, 3]);
    expect(mode.stroke).toBeUndefined();
    hoverCell(8, 3);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Concrete slab: 20 glint", over(8, 3));
  });

  it("drops the stroke when the mode is left, so a re-picked slab starts clean", () => {
    press([6, 3]);
    moveTo([7, 3]);
    mode.cancel();
    control.step();
    mode.enterSlab();
    hoverCell(8, 8);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Slabs must touch existing concrete", over(8, 8));
  });

  it("never walks from the last cell of an earlier stroke", () => {
    stroke([6, 3], [7, 3]);
    submit.mockClear();
    stroke([6, 5]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 5)]);
  });

  it("drops the stroke on blur and starts the next one at its own press", () => {
    press([6, 3]);
    moveTo([7, 3]);
    control.abort();
    expect(mode.stroke).toBeUndefined();
    submit.mockClear();
    stroke([6, 5], [6, 4]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 5), placeSlabAt(6, 4)]);
  });

  it("lays nothing while the cursor is off the play area and does not walk through those cells", () => {
    press([6, 3]);
    moveTo([7, 3]);
    moveOffCanvas([8, 3], [9, 3], [10, 3]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 3), placeSlabAt(7, 3)]);
  });

  it("restarts the walk from the first visible cell when the cursor comes back", () => {
    press([6, 3]);
    moveTo([7, 3]);
    moveOffCanvas([8, 3]);
    moveTo([6, 5]);
    moveTo([6, 6]);
    expect(slabCommands()).toEqual([
      placeSlabAt(6, 3),
      placeSlabAt(7, 3),
      placeSlabAt(6, 5),
      placeSlabAt(6, 6),
    ]);
  });

  it("lays nothing when the release is off the play area", () => {
    press([6, 3]);
    control.confirm(over(7, 3), false);
    expect(slabCommands()).toEqual([]);
    expect(mode.stroke).toBeUndefined();
  });

  it("lays the pressed tile once the cursor first reaches the play area after starting off it", () => {
    press([6, 3]);
    moveOffCanvas([7, 3]);
    moveTo([6, 3]);
    expect(slabCommands()).toEqual([placeSlabAt(6, 3)]);
  });

  it("leaves the label where it was while the cursor is off the play area", () => {
    press([6, 3]);
    moveTo([7, 3]);
    moveOffCanvas([9, 3]);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("2 slab tiles: 40 glint", over(7, 3));
  });

  it("shows no readout while the pointer is off the map", () => {
    mode.enterSlab();
    control.hover({ sx: -50, sy: -50 });
    control.step();
    expect(showLabel).not.toHaveBeenCalled();
  });

  it("keeps the stroke across frames and drops it when the mode is left", () => {
    press([6, 3]);
    moveTo([7, 3]);
    control.step();
    control.step();
    expect(mode.stroke?.laid).toBe(2);
    mode.cancel();
    expect(mode.stroke).toBeUndefined();
  });

  it("lays nothing for a drag that was never pressed in slab mode", () => {
    hoverCell(6, 3);
    moveTo([6, 3]);
    expect(slabCommands()).toEqual([]);
  });
});
