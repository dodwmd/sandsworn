import { tileArea } from "../../src/render/ghost";
import { describe, expect, it } from "vitest";
import { PlacementMode } from "../../src/ui/placement";

const area = tileArea(9, 9, () => true);
const footprint = { w: 2, h: 2 };

describe("placement mode leave and last placed", () => {
  it("drops the ghost but stays in placement when the cursor leaves the map", () => {
    const mode = new PlacementMode(0);
    mode.enterStructure("power", footprint);
    mode.hover(1, 1, area);
    mode.leave();
    expect(mode.ghost).toEqual([]);
    expect(mode.state.kind).toBe("placingStructure");
    expect(mode.confirm(area)).toBeUndefined();
  });

  it("remembers the structure of the last placement command", () => {
    const mode = new PlacementMode(0);
    expect(mode.lastPlaced).toBeUndefined();
    mode.enterStructure("power", footprint);
    mode.hover(1, 1, area);
    mode.confirm(area);
    expect(mode.lastPlaced).toBe("power");
  });

  it("forgets it when the player cancels or starts another placement", () => {
    const mode = new PlacementMode(0);
    mode.enterStructure("power", footprint);
    mode.hover(1, 1, area);
    mode.confirm(area);
    mode.enterStructure("barracks", footprint);
    expect(mode.lastPlaced).toBeUndefined();
    mode.hover(1, 1, area);
    mode.confirm(area);
    mode.cancel();
    expect(mode.lastPlaced).toBeUndefined();
  });
});
