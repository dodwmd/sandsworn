import { describe, expect, it } from "vitest";
import type { PlacementArea } from "../../src/render/ghost";
import { PlacementMode } from "../../src/ui/placement";
import type { PlacementState } from "../../src/ui/placement";

const open: PlacementArea = { width: 12, height: 9, isValid: () => true };

function structureMode(): PlacementMode {
  const mode = new PlacementMode(3);
  mode.enterStructure("refinery", { w: 3, h: 2 });
  return mode;
}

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
  const switches: readonly [string, (mode: PlacementMode) => void, PlacementState][] = [
    [
      "a different structure",
      (mode) => {
        mode.enterStructure("barracks", { w: 1, h: 1 });
      },
      { kind: "placingStructure", structureId: "barracks" },
    ],
    [
      "the same structure",
      (mode) => {
        mode.enterStructure("refinery", { w: 3, h: 2 });
      },
      { kind: "placingStructure", structureId: "refinery" },
    ],
  ];

  it.each(switches)("discards the hover when validation re-enters %s", (_n, reenter, expected) => {
    const mode = structureMode();
    mode.hover(
      2,
      2,
      reentrant(() => {
        reenter(mode);
      }),
    );
    expect(mode.state).toEqual(expected);
    expect(mode.ghost).toEqual([]);
  });

  it.each(switches)("emits no command when validation re-enters %s", (_n, reenter, expected) => {
    const mode = structureMode();
    mode.hover(2, 2, open);
    expect(
      mode.confirm(
        reentrant(() => {
          reenter(mode);
        }),
      ),
    ).toBeUndefined();
    expect(mode.state).toEqual(expected);
    expect(mode.ghost).toEqual([]);
  });

  it("discards the hover when slab mode is re-entered during hover", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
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

  it("emits no command when slab mode is re-entered during confirm", () => {
    const mode = new PlacementMode(3);
    mode.enterSlab();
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
