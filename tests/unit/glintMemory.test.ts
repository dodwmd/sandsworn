import { describe, expect, it } from "vitest";
import { EXPLORED, HIDDEN, VISIBLE } from "../../src/shared/fogState";
import { Grid } from "../../src/sim/terrain";
import { GlintMemory } from "../../src/worker/glintMemory";

const WIDTH = 4;
const HEIGHT = 2;
const TILES = WIDTH * HEIGHT;

function gridWith(amounts: Record<number, number>): Grid {
  const grid = new Grid(WIDTH, HEIGHT);
  for (const [tile, amount] of Object.entries(amounts)) {
    grid.setGlint(Number(tile) % WIDTH, Math.floor(Number(tile) / WIDTH), amount);
  }
  return grid;
}

const fogOf = (...states: number[]): Uint8Array => Uint8Array.from(states);
const everyTile = (state: number): Uint8Array => new Uint8Array(TILES).fill(state);
const pairs = (delta: Int32Array): number[][] =>
  Array.from({ length: delta.length / 2 }, (_, i) => [delta[2 * i], delta[2 * i + 1]]);

describe("GlintMemory", () => {
  it("reports every visible tile once, including empty ones", () => {
    const memory = new GlintMemory();
    const grid = gridWith({ 1: 40, 5: 7 });
    expect(pairs(memory.changes(grid, everyTile(VISIBLE)))).toHaveLength(TILES);
    expect(memory.changes(grid, everyTile(VISIBLE))).toHaveLength(0);
  });

  it("reports a visible tile again when its amount changes", () => {
    const memory = new GlintMemory();
    const grid = gridWith({ 1: 40 });
    memory.changes(grid, everyTile(VISIBLE));
    grid.mine(1, 0, 15);
    expect(pairs(memory.changes(grid, everyTile(VISIBLE)))).toEqual([[1, 25]]);
    grid.mine(1, 0, 25);
    expect(pairs(memory.changes(grid, everyTile(VISIBLE)))).toEqual([[1, 0]]);
  });

  it("never reports a hidden tile", () => {
    const memory = new GlintMemory();
    const grid = gridWith({ 1: 40 });
    expect(memory.changes(grid, everyTile(HIDDEN))).toHaveLength(0);
  });

  it("keeps the last seen amount of an explored tile and shows the new one when seen again", () => {
    const memory = new GlintMemory();
    const grid = gridWith({ 1: 40 });
    memory.changes(grid, everyTile(VISIBLE));
    grid.mine(1, 0, 30);
    const explored = fogOf(...new Array<number>(TILES).fill(EXPLORED));
    expect(memory.changes(grid, explored)).toHaveLength(0);
    expect(pairs(memory.changes(grid, everyTile(VISIBLE)))).toEqual([[1, 10]]);
  });

  it("treats every tile as visible when there is no fog grid", () => {
    const memory = new GlintMemory();
    const grid = gridWith({ 2: 9 });
    expect(pairs(memory.changes(grid, new Uint8Array(0)))).toHaveLength(TILES);
  });

  it("does not leak a tile the player has never seen when others are visible", () => {
    const memory = new GlintMemory();
    const grid = gridWith({ 0: 11, 1: 22 });
    const vis = fogOf(VISIBLE, HIDDEN, HIDDEN, HIDDEN, HIDDEN, HIDDEN, HIDDEN, HIDDEN);
    expect(pairs(memory.changes(grid, vis))).toEqual([[0, 11]]);
  });
});
