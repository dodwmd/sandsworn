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
    expect(mode.confirm(open)).toBeUndefined();
  });

  it("cancel returns to idle and clears the ghost", () => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    mode.cancel();
    expect(mode.state).toEqual({ kind: "idle" });
    expect(mode.ghost).toEqual([]);
    expect(mode.confirm(open)).toBeUndefined();
  });

  it("cancel from slab mode returns to idle", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(1, 1, open);
    mode.cancel();
    expect(mode.state).toEqual({ kind: "idle" });
    expect(mode.confirm(open)).toBeUndefined();
  });

  it("entering a mode discards the previous hover", () => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    mode.enterSlab();
    expect(mode.ghost).toEqual([]);
    expect(mode.confirm(open)).toBeUndefined();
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
    expect(mode.confirm(open)).toEqual({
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
    expect(mode.confirm(blockedAt(7, 5))).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingStructure", structureId: "refinery" });
  });

  it("emits nothing before any hover", () => {
    expect(structureMode().confirm(open)).toBeUndefined();
  });

  it("emits nothing when fully invalid", () => {
    const mode = structureMode();
    mode.hover(5, 4, closed);
    expect(mode.confirm(closed)).toBeUndefined();
  });

  it("emits placeSlab and stays in slab mode for repeats", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(7, 3, open);
    expect(mode.confirm(open)).toEqual({ type: "placeSlab", player: 3, x: 7, y: 3 });
    expect(mode.state).toEqual({ kind: "placingSlab" });
    mode.hover(8, 6, open);
    expect(mode.confirm(open)).toEqual({ type: "placeSlab", player: 3, x: 8, y: 6 });
  });

  it("emits no slab command on an invalid cell", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(7, 3, closed);
    expect(mode.confirm(closed)).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingSlab" });
  });
});

describe("PlacementMode confirm at click time", () => {
  it("re-validates against the current area", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(1, 1, open);
    expect(mode.confirm(closed)).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingSlab" });
    expect(mode.ghost).toEqual([{ x: 1, y: 1, valid: false }]);
  });

  it("emits once the world allows the hovered cell again", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(1, 1, closed);
    expect(mode.confirm(open)).toEqual({ type: "placeSlab", player: 3, x: 1, y: 1 });
  });

  it("re-validates structure footprints and stays in mode", () => {
    const mode = structureMode();
    mode.hover(5, 4, open);
    expect(mode.confirm(blockedAt(6, 5))).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingStructure", structureId: "refinery" });
  });
});

describe("PlacementMode hover failures", () => {
  it("clears the previous cell when the area throws", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(4, 4, open);
    const throwing: PlacementArea = {
      width: 12,
      height: 9,
      isValid: () => {
        throw new Error("boom");
      },
    };
    expect(() => {
      mode.hover(5, 5, throwing);
    }).toThrow("boom");
    expect(mode.ghost).toEqual([]);
    expect(mode.confirm(open)).toBeUndefined();
  });
});

describe("PlacementMode confirm revalidation failures", () => {
  const throwing: PlacementArea = {
    width: 12,
    height: 9,
    isValid: () => {
      throw new Error("boom");
    },
  };

  it("clears the hover when the area throws at confirm", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(1, 1, open);
    expect(() => mode.confirm(throwing)).toThrow("boom");
    expect(mode.ghost).toEqual([]);
    expect(mode.state).toEqual({ kind: "placingSlab" });
    expect(mode.confirm(open)).toBeUndefined();
  });

  it("revalidates against the confirm area when its size differs", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(10, 8, open);
    expect(mode.ghost.every((cell) => cell.valid)).toBe(true);
    const small: PlacementArea = { width: 5, height: 5, isValid: () => true };
    expect(mode.confirm(small)).toBeUndefined();
    expect(mode.ghost.length).toBeGreaterThan(0);
    expect(mode.ghost.every((cell) => !cell.valid)).toBe(true);
    expect(mode.state).toEqual({ kind: "placingSlab" });
  });
});

describe("PlacementMode non-integer coordinates", () => {
  it.each([2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects slab x %s",
    (x) => {
      const mode = new PlacementMode(3);
      mode.enterSlab();
      mode.hover(x, 3, open);
      expect(mode.confirm(open)).toBeUndefined();
    },
  );

  it.each([3.25, Number.NaN, Number.POSITIVE_INFINITY])("rejects slab y %s", (y) => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(2, y, open);
    expect(mode.confirm(open)).toBeUndefined();
  });

  it("rejects fractional footprint sizes", () => {
    for (const footprint of [
      { w: 1.5, h: 2 },
      { w: 2, h: 1.5 },
    ]) {
      const mode = new PlacementMode(3);
      mode.enterStructure("refinery", footprint);
      mode.hover(2, 2, open);
      expect(mode.confirm(open)).toBeUndefined();
    }
  });

  it("accepts negative zero as the origin cell", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
    mode.hover(-0, -0, open);
    const command = mode.confirm(open);
    expect(command).toMatchObject({ type: "placeSlab", x: 0, y: 0 });
    expect(Object.is(command && "x" in command ? command.x : 1, 0)).toBe(true);
    expect(Object.is(command && "y" in command ? command.y : 1, 0)).toBe(true);
  });

  it("returns to idle only for structures", () => {
    const mode = structureMode();
    mode.hover(1, 1, open);
    mode.confirm(open);
    expect(mode.state).toEqual({ kind: "idle" });
    mode.hover(1, 1, open);
    expect(mode.confirm(open)).toBeUndefined();
  });
});

describe("PlacementMode re-entrancy during validation", () => {
  const reentrant = (onValidate: () => void): PlacementArea => ({
    width: 12,
    height: 9,
    isValid: () => {
      onValidate();
      return true;
    },
  });

  it("returns no command when validation cancels during confirm", () => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    expect(
      mode.confirm(
        reentrant(() => {
          mode.cancel();
        }),
      ),
    ).toBeUndefined();
    expect(mode.ghost).toEqual([]);
    expect(mode.state).toEqual({ kind: "idle" });
  });

  it("shows no ghost when validation cancels during hover", () => {
    const mode = structureMode();
    mode.hover(
      2,
      2,
      reentrant(() => {
        mode.cancel();
      }),
    );
    expect(mode.ghost).toEqual([]);
    expect(mode.state).toEqual({ kind: "idle" });
  });

  it("discards the hover when validation switches mode during hover", () => {
    const mode = structureMode();
    mode.hover(
      2,
      2,
      reentrant(() => {
        mode.enterSlab();
      }),
    );
    expect(mode.state).toEqual({ kind: "placingSlab" });
    expect(mode.ghost).toEqual([]);
  });

  it("emits no command when validation switches mode during confirm", () => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    expect(
      mode.confirm(
        reentrant(() => {
          mode.enterSlab();
        }),
      ),
    ).toBeUndefined();
    expect(mode.state).toEqual({ kind: "placingSlab" });
    expect(mode.ghost).toEqual([]);
  });
});
