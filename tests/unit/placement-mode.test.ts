import { describe, expect, it } from "vitest";
import type { PlacementArea } from "../../src/render/ghost";
import { PlacementMode } from "../../src/ui/placement";

const open: PlacementArea = { width: 12, height: 9, isValid: () => true };
const closed: PlacementArea = { width: 12, height: 9, isValid: () => false };
const blockedAt = (bx: number, by: number): PlacementArea => ({
  width: 12,
  height: 9,
  isValid: (x, y) => x !== bx || y !== by,
});

function structureMode(): PlacementMode {
  const mode = new PlacementMode(3);
  mode.enterStructure("refinery", { w: 3, h: 2 });
  return mode;
}

describe("PlacementMode transitions", () => {
  it("starts idle with no ghost", () => {
    const mode = new PlacementMode(3);
    expect(mode.state).toEqual({ kind: "idle" });
    expect(mode.ghost).toEqual([]);
  });

  it("enters structure and slab modes", () => {
    const mode = structureMode();
    expect(mode.state).toEqual({ kind: "placingStructure", structureId: "refinery" });
    mode.enterSlab();
    expect(mode.state).toEqual({ kind: "placingSlab" });
  });

  it("ignores hover while idle", () => {
    const mode = new PlacementMode(3);
    mode.hover(2, 2, open);
    expect(mode.ghost).toEqual([]);
    expect(mode.confirm()).toBeUndefined();
  });

  it("cancel returns to idle and clears the ghost", () => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    mode.cancel();
    expect(mode.state).toEqual({ kind: "idle" });
    expect(mode.ghost).toEqual([]);
    expect(mode.confirm()).toBeUndefined();
  });

  it("cancel from slab mode returns to idle", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(1, 1, open);
    mode.cancel();
    expect(mode.state).toEqual({ kind: "idle" });
    expect(mode.confirm()).toBeUndefined();
  });

  it("entering a mode discards the previous hover", () => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    mode.enterSlab();
    expect(mode.ghost).toEqual([]);
    expect(mode.confirm()).toBeUndefined();
  });
});

describe("PlacementMode ghost", () => {
  it("hover builds the footprint ghost at the cell", () => {
    const mode = structureMode();
    mode.hover(5, 4, blockedAt(6, 5));
    expect(mode.ghost).toHaveLength(6);
    expect(mode.ghost.filter((c) => !c.valid)).toEqual([{ x: 6, y: 5, valid: false }]);
  });

  it("the latest hover replaces the previous ghost", () => {
    const mode = structureMode();
    mode.hover(5, 4, open);
    mode.hover(1, 2, open);
    expect(mode.ghost[0]).toEqual({ x: 1, y: 2, valid: true });
  });

  it("slab ghost is a single cell", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(7, 3, open);
    expect(mode.ghost).toEqual([{ x: 7, y: 3, valid: true }]);
  });
});

describe("PlacementMode confirm", () => {
  it("emits placeStructure at the hovered cell and returns to idle", () => {
    const mode = structureMode();
    mode.hover(5, 4, open);
    expect(mode.confirm()).toEqual({
      type: "placeStructure",
      player: 3,
      structureId: "refinery",
      x: 5,
      y: 4,
    });
    expect(mode.state).toEqual({ kind: "idle" });
  });

  it("emits nothing and stays in mode when one footprint cell is invalid", () => {
    const mode = structureMode();
    mode.hover(5, 4, blockedAt(7, 5));
    expect(mode.confirm()).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingStructure", structureId: "refinery" });
  });

  it("emits nothing before any hover", () => {
    expect(structureMode().confirm()).toBeUndefined();
  });

  it("emits nothing when fully invalid", () => {
    const mode = structureMode();
    mode.hover(5, 4, closed);
    expect(mode.confirm()).toBeUndefined();
  });

  it("emits placeSlab and stays in slab mode for repeats", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(7, 3, open);
    expect(mode.confirm()).toEqual({ type: "placeSlab", player: 3, x: 7, y: 3 });
    expect(mode.state).toEqual({ kind: "placingSlab" });
    mode.hover(8, 6, open);
    expect(mode.confirm()).toEqual({ type: "placeSlab", player: 3, x: 8, y: 6 });
  });

  it("emits no slab command on an invalid cell", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(7, 3, closed);
    expect(mode.confirm()).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingSlab" });
  });
});
