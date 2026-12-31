import { beforeEach, describe, expect, it, vi } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { OccupancyView } from "../../src/game/placementArea";
import { createPlacementControl, type PlacementControl } from "../../src/game/placementControl";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import type { GhostCell } from "../../src/render/ghost";
import { createDefLookup, EntityKind } from "../../src/sim/defs";
import { PlacementMode } from "../../src/ui/placement";
import { levelWithSlab, over, PIXELS_PER_CELL } from "./support/placementRig";
import { EMPTY_HUD, snapshotOfRows, type Row } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const defs = createDefLookup(data);
const POWER = defs.structure("power")?.index ?? -1;

let tick = 1;
let rows: Row[] = [];
let scroll = 0;
let supplies = 1000;
const SLAB_COST = 20;

const view = (): OccupancyView => ({
  snapshot: { ...snapshotOfRows(tick, rows), hud: { ...EMPTY_HUD, supplies } },
  defs,
  unitDefOf: createUnitDefLookup(data),
});

const cellAt = ({ sx, sy }: { sx: number; sy: number }): { x: number; y: number } | null =>
  sx < 0 || sy < 0
    ? null
    : { x: Math.floor(sx / PIXELS_PER_CELL) + scroll, y: Math.floor(sy / PIXELS_PER_CELL) };

let mode: PlacementMode;
let control: PlacementControl;
const show = vi.fn<(cells: readonly GhostCell[]) => void>();
const hide = vi.fn();
const submit = vi.fn();
const showLabel = vi.fn<(text: string, point: { sx: number; sy: number }) => void>();
const hideLabel = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  tick = 1;
  rows = [];
  scroll = 0;
  supplies = 1000;
  mode = new PlacementMode(0);
  control = createPlacementControl({
    mode,
    level: levelWithSlab(),
    slabCost: SLAB_COST,
    ghost: { show, hide },
    label: { show: showLabel, hide: hideLabel },
    view,
    cellAt,
    submit,
  });
});

const hoverCell = (x: number, y: number): void => {
  control.hover(over(x, y));
};
const lastShown = (): GhostCell[] => [...(show.mock.lastCall?.[0] ?? [])];
const startPlacing = (): void => {
  mode.enterStructure("power", { w: 2, h: 2 });
};

describe("placement control", () => {
  it("tells a start listener of each placement until it is disposed", () => {
    const started = vi.fn();
    const stop = control.onStart(started);
    startPlacing();
    expect(started).toHaveBeenCalledTimes(1);
    stop();
    startPlacing();
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("is inactive until a structure is chosen", () => {
    expect(control.active()).toBe(false);
    startPlacing();
    expect(control.active()).toBe(true);
  });

  it("draws a ghost from the hovered cell as its top-left corner", () => {
    startPlacing();
    hoverCell(3, 4);
    control.step();
    expect(lastShown().map((c) => [c.x, c.y, c.valid])).toEqual([
      [3, 4, true],
      [4, 4, true],
      [3, 5, true],
      [4, 5, true],
    ]);
  });

  it("colours cells off the slab invalid", () => {
    startPlacing();
    hoverCell(5, 5);
    control.step();
    expect(lastShown().map((c) => c.valid)).toEqual([true, false, false, false]);
  });

  it("says why next to the cursor when the footprint is refused", () => {
    startPlacing();
    hoverCell(5, 5);
    control.step();
    expect(showLabel).toHaveBeenLastCalledWith("Needs concrete", over(5, 5));
  });

  it("shows no reason over a valid footprint", () => {
    startPlacing();
    hoverCell(3, 3);
    control.step();
    expect(showLabel).not.toHaveBeenCalled();
    expect(hideLabel).toHaveBeenCalled();
  });

  it("hides the reason when the cursor leaves the map", () => {
    startPlacing();
    hoverCell(5, 5);
    control.step();
    control.hover({ sx: -5, sy: 4 });
    control.step();
    expect(hideLabel).toHaveBeenCalled();
    expect(hideLabel.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
      showLabel.mock.invocationCallOrder.at(-1) ?? 0,
    );
  });

  it("places at the cell that was clicked, not at the last hovered one", () => {
    startPlacing();
    hoverCell(3, 3);
    control.confirm(over(4, 2), true);
    expect(submit).toHaveBeenCalledExactlyOnceWith([
      { type: "placeStructure", player: 0, structureId: "power", x: 4, y: 2 },
    ]);
    expect(control.active()).toBe(false);
  });

  it("places without any earlier hover", () => {
    startPlacing();
    control.confirm(over(3, 3), true);
    expect(submit).toHaveBeenCalledOnce();
  });

  it("sends nothing and stays placing when the click is off the map", () => {
    startPlacing();
    hoverCell(3, 3);
    control.confirm({ sx: -5, sy: 4 }, true);
    expect(submit).not.toHaveBeenCalled();
    expect(control.active()).toBe(true);
  });

  it("sends nothing and stays placing when the click lands under the HUD", () => {
    startPlacing();
    hoverCell(3, 3);
    control.confirm(over(3, 3), false);
    expect(submit).not.toHaveBeenCalled();
    expect(control.active()).toBe(true);
  });

  it("sends nothing and stays placing when the clicked ghost is invalid", () => {
    startPlacing();
    control.confirm(over(5, 5), true);
    expect(submit).not.toHaveBeenCalled();
    expect(control.active()).toBe(true);
  });

  it("drops the ghost when the cursor leaves the map", () => {
    startPlacing();
    hoverCell(3, 3);
    control.step();
    control.hover({ sx: -5, sy: 4 });
    control.step();
    expect(hide).toHaveBeenCalledOnce();
  });

  it("cancels the mode and hides the ghost once", () => {
    startPlacing();
    hoverCell(3, 3);
    control.step();
    control.cancel();
    control.step();
    control.step();
    expect(control.active()).toBe(false);
    expect(hide).toHaveBeenCalledOnce();
  });

  it("follows the cursor when the camera moves under it without a mouse move", () => {
    startPlacing();
    hoverCell(3, 3);
    control.step();
    scroll = 1;
    control.step();
    expect(lastShown().map((c) => [c.x, c.y])[0]).toEqual([4, 3]);
  });

  it("recomputes valid and invalid when a new snapshot arrives", () => {
    startPlacing();
    hoverCell(3, 3);
    control.step();
    expect(lastShown().every((c) => c.valid)).toBe(true);
    tick = 2;
    rows = [{ id: 1, x: 3, y: 3, kind: EntityKind.structure, def: POWER }];
    control.step();
    expect(lastShown().every((c) => !c.valid)).toBe(true);
  });

  it("uploads the ghost only when it changed", () => {
    startPlacing();
    hoverCell(3, 3);
    control.step();
    control.step();
    control.step();
    expect(show).toHaveBeenCalledOnce();
    hide.mockClear();
    control.cancel();
    control.step();
    control.step();
    expect(hide).toHaveBeenCalledOnce();
  });

  it("does nothing without a snapshot", () => {
    const blind = createPlacementControl({
      mode,
      level: levelWithSlab(),
      slabCost: SLAB_COST,
      ghost: { show, hide },
      label: { show: showLabel, hide: hideLabel },
      view: () => undefined,
      cellAt,
      submit,
    });
    startPlacing();
    blind.hover(over(3, 3));
    blind.confirm(over(3, 3), true);
    blind.step();
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("placement control in slab mode", () => {
  beforeEach(() => {
    mode.enterSlab();
  });

  const shownValidity = (x: number, y: number): boolean[] => {
    hoverCell(x, y);
    control.step();
    return lastShown().map((cell) => cell.valid);
  };

  it("colours the tile beside the slab valid", () => {
    expect(shownValidity(6, 3)).toEqual([true]);
  });

  it("colours a tile that is already slab invalid", () => {
    expect(shownValidity(3, 3)).toEqual([false]);
  });

  it("colours a tile away from every slab invalid", () => {
    expect(shownValidity(8, 8)).toEqual([false]);
  });

  it("places the clicked slab and stays in slab mode for the next one", () => {
    control.confirm(over(6, 3), true);
    control.confirm(over(6, 4), true);
    expect(submit.mock.calls).toEqual([
      [[{ type: "placeSlab", player: 0, x: 6, y: 3 }]],
      [[{ type: "placeSlab", player: 0, x: 6, y: 4 }]],
    ]);
    expect(control.active()).toBe(true);
  });

  it("sends nothing for a click on an invalid tile", () => {
    control.confirm(over(8, 8), true);
    expect(submit).not.toHaveBeenCalled();
  });
});
