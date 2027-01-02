import { describe, expect, it } from "vitest";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import { Grid } from "../../src/sim/terrain";
import { SlabMemory } from "../../src/worker/slabMemory";

const WIDTH = 4;
const HEIGHT = 2;
const TILES = WIDTH * HEIGHT;

function gridWithSlabs(...tiles: number[]): Grid {
  const grid = new Grid(WIDTH, HEIGHT);
  for (const tile of tiles) grid.slabs[tile] = 1;
  return grid;
}

const fogOf = (...states: number[]): Uint8Array => Uint8Array.from(states);
const everyTile = (state: number): Uint8Array => new Uint8Array(TILES).fill(state);

describe("SlabMemory", () => {
  it("reports a visible slab tile once", () => {
    const memory = new SlabMemory();
    const grid = gridWithSlabs(2, 5);
    expect(Array.from(memory.newlySeen(grid, everyTile(VISIBLE)))).toEqual([2, 5]);
    expect(memory.newlySeen(grid, everyTile(VISIBLE))).toHaveLength(0);
  });

  it("never reports a slab on a hidden or merely explored tile", () => {
    const memory = new SlabMemory();
    const grid = gridWithSlabs(0, 1);
    expect(memory.newlySeen(grid, fogOf(HIDDEN, EXPLORED, 0, 0, 0, 0, 0, 0))).toHaveLength(0);
  });

  it("reports a slab laid in the fog when its tile is first seen", () => {
    const memory = new SlabMemory();
    const grid = gridWithSlabs(3);
    expect(memory.newlySeen(grid, everyTile(HIDDEN))).toHaveLength(0);
    expect(Array.from(memory.newlySeen(grid, everyTile(VISIBLE)))).toEqual([3]);
  });

  it("treats an empty fog grid as everything seen", () => {
    const memory = new SlabMemory();
    expect(Array.from(memory.newlySeen(gridWithSlabs(7), new Uint8Array(0)))).toEqual([7]);
  });
});
