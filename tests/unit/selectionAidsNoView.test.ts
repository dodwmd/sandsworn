import { describe, expect, it, vi } from "vitest";
import { createSelectionAids } from "../../src/game/selectionAidsPort";

function aidsWithoutView(): {
  aids: ReturnType<typeof createSelectionAids>;
  centre: ReturnType<typeof vi.fn>;
  area: ReturnType<typeof vi.fn>;
} {
  const centre = vi.fn();
  const area = vi.fn(() => ({ left: 0, top: 0, right: 800, bottom: 600, covered: [] }));
  const aids = createSelectionAids({
    view: () => undefined,
    area,
    centre,
    lastBuilt: () => undefined,
  });
  return { aids, centre, area };
}

describe("selection aids before the first snapshot", () => {
  it("find no units of a type", () => {
    const { aids, area } = aidsWithoutView();
    let found: readonly number[] = [-1];
    expect(() => {
      found = aids.sameType(1);
    }).not.toThrow();
    expect(found).toEqual([]);
    expect(area).not.toHaveBeenCalled();
  });

  it("do not move the camera", () => {
    const { aids, centre } = aidsWithoutView();
    expect(() => {
      aids.focus([1, 2]);
    }).not.toThrow();
    expect(centre).not.toHaveBeenCalled();
  });

  it("have no last built structure", () => {
    expect(aidsWithoutView().aids.lastBuilt()).toBeUndefined();
  });
});
