import { describe, expect, it } from "vitest";
import { Grid } from "../../src/sim/terrain";

describe("Grid", () => {
  it("uses typed arrays", () => {
    const g = new Grid(2, 2);
    expect(g.terrains).toBeInstanceOf(Uint8Array);
    expect(g.spices).toBeInstanceOf(Int32Array);
    expect(g.slabs).toBeInstanceOf(Uint8Array);
  });
  it("creates sand by default and bounds-checks", () => {
    const g = new Grid(4, 3);
    expect(g.terrain(0, 0)).toBe("sand");
    expect(g.inBounds(3, 2)).toBe(true);
    expect(g.inBounds(4, 0)).toBe(false);
    expect(g.inBounds(-1, 0)).toBe(false);
  });
  it("tracks terrain, spice and slabs", () => {
    const g = new Grid(4, 4);
    g.setTerrain(1, 1, "rock");
    g.setSpice(2, 2, 100);
    expect(g.terrain(1, 1)).toBe("rock");
    expect(g.terrain(2, 2)).toBe("spice");
    expect(g.spice(2, 2)).toBe(100);
    g.setSlab(1, 1, true);
    expect(g.slab(1, 1)).toBe(true);
  });
  it("is safe ground on rock or slab, unsafe on sand/spice", () => {
    const g = new Grid(3, 3);
    g.setTerrain(0, 0, "rock");
    g.setSpice(1, 1, 50);
    expect(g.isSafe(0, 0)).toBe(true);
    expect(g.isSafe(2, 2)).toBe(false);
    expect(g.isSafe(1, 1)).toBe(false);
  });
  it("mining spice reduces it and reverts to sand at zero", () => {
    const g = new Grid(2, 2);
    g.setSpice(0, 0, 30);
    expect(g.mine(0, 0, 20)).toBe(20);
    expect(g.mine(0, 0, 20)).toBe(10);
    expect(g.terrain(0, 0)).toBe("sand");
  });
});
