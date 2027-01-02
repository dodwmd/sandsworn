import { describe, expect, it } from "vitest";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import { createSlabPaint } from "../../src/game/slabPaint";
import { TICKS_PER_SECOND } from "../../src/shared/tickRate";
import { EMPTY_HUD, snapshotOfRows } from "./support/snapshotFixtures";

const SIZE = 6;
const COST = 20;

function level(): LevelTerrain {
  const slab = new Uint8Array(SIZE * SIZE);
  slab[0] = 1;
  return { width: SIZE, height: SIZE, terrain: new Uint8Array(SIZE * SIZE).fill(1), slab };
}

const snapshotAt = (
  tick: number,
  supplies: number,
  committed = 0,
): ReturnType<typeof snapshotOfRows> => ({
  ...snapshotOfRows(tick, []),
  hud: { ...EMPTY_HUD, supplies, committed },
});

const EXPLORED = 1;
const HIDDEN = 0;
const SEEN = 2;
const ONE = { w: 1, h: 1 };

function withSight(
  tick: number,
  dark: Readonly<Record<number, number>>,
): ReturnType<typeof snapshotAt> {
  const vis = new Uint8Array(SIZE * SIZE).fill(SEEN);
  for (const [index, state] of Object.entries(dark)) vis[Number(index)] = state;
  return { ...snapshotAt(tick, 1000), vis };
}

describe("slab paint sight", () => {
  it.each([
    ["explored but dark", EXPLORED],
    ["never seen", HIDDEN],
  ])("refuses a tile that is %s, as the handler does", (_name, state) => {
    const area = createSlabPaint(level(), COST).areaFor(withSight(1, { 1: state }));
    expect(area.judge(1, 0, ONE)).toEqual({ bad: [1], reason: "notSeen" });
    expect(area.judge(0, 1, ONE).reason).toBeUndefined();
  });

  it("does not count slab on a dark tile as something to touch", () => {
    const area = createSlabPaint(level(), COST).areaFor(withSight(1, { 0: EXPLORED }));
    expect(area.judge(1, 0, ONE).reason).toBe("notAdjacent");
  });

  it("does not let a stroke reach past a dark tile it could not lay", () => {
    const paint = createSlabPaint(level(), COST);
    paint.lay(1, 0, 1);
    const area = paint.areaFor(withSight(1, { 2: EXPLORED }));
    expect(area.judge(2, 0, ONE).reason).toBe("notSeen");
    expect(area.judge(3, 0, ONE).reason).toBe("notAdjacent");
  });

  it("judges every tile by the grid alone when the snapshot has no fog", () => {
    const area = createSlabPaint(level(), COST).areaFor(snapshotAt(1, 100));
    expect(area.judge(1, 0, ONE).reason).toBeUndefined();
  });
});

describe("slab paint", () => {
  it("treats a tile laid this stroke as concrete for the next one", () => {
    const paint = createSlabPaint(level(), COST);
    paint.lay(1, 0, 1);
    const area = paint.areaFor(snapshotAt(1, 100));
    expect(area.judge(2, 0, { w: 1, h: 1 }).reason).toBeUndefined();
    expect(area.judge(1, 0, { w: 1, h: 1 }).bad).toEqual([]);
    expect(paint.isLaid(1, 0)).toBe(true);
    expect(paint.isLaid(2, 0)).toBe(false);
  });

  it("charges tiles still in flight against the glint on hand", () => {
    const paint = createSlabPaint(level(), COST);
    paint.lay(1, 0, 1);
    const area = paint.areaFor(snapshotAt(1, COST));
    expect(area.judge(2, 0, { w: 1, h: 1 }).reason).toBe("notEnoughSupplies");
  });

  it("keeps an unconfirmed tile for exactly a second and then forgets it", () => {
    const paint = createSlabPaint(level(), COST);
    paint.lay(1, 0, 1);
    paint.areaFor(snapshotAt(1 + TICKS_PER_SECOND, COST));
    expect(paint.isLaid(1, 0)).toBe(true);
    paint.areaFor(snapshotAt(2 + TICKS_PER_SECOND, COST));
    expect(paint.isLaid(1, 0)).toBe(false);
  });

  it("counts glint already committed to the build queue as spent", () => {
    const paint = createSlabPaint(level(), COST);
    const area = paint.areaFor(snapshotAt(1, COST * 2, COST));
    expect(area.judge(1, 0, { w: 1, h: 1 }).reason).toBeUndefined();
    paint.lay(1, 0, 1);
    const after = paint.areaFor(snapshotAt(1, COST * 2, COST));
    expect(after.judge(2, 0, { w: 1, h: 1 }).reason).toBe("notEnoughSupplies");
    const short = createSlabPaint(level(), COST).areaFor(snapshotAt(1, COST * 2, COST + 1));
    expect(short.judge(1, 0, { w: 1, h: 1 }).reason).toBe("notEnoughSupplies");
  });

  it("names a tile off the map without marking any tile bad", () => {
    const area = createSlabPaint(level(), COST).areaFor(snapshotAt(1, COST));
    expect(area.judge(-1, 0, { w: 1, h: 1 })).toEqual({ bad: [], reason: "outOfBounds" });
    expect(area.judge(SIZE, 0, { w: 1, h: 1 })).toEqual({ bad: [], reason: "outOfBounds" });
  });

  it("stops tracking a tile once the level shows it as concrete", () => {
    const terrain = level();
    const paint = createSlabPaint(terrain, COST);
    paint.lay(1, 0, 1);
    terrain.slab[1] = 1;
    const area = paint.areaFor(snapshotAt(2, COST));
    expect(area.judge(2, 0, { w: 1, h: 1 }).reason).toBeUndefined();
  });

  it("explains a refusal outside a stroke and prices a stroke inside it", () => {
    const paint = createSlabPaint(level(), COST);
    expect(paint.describe("notAdjacent", 0)).toBe("Slabs must touch existing concrete");
    expect(paint.describe(undefined, 0)).toBe("Concrete slab: 20 glint");
    expect(paint.describe(undefined, 1)).toBe("1 slab tile: 20 glint");
    expect(paint.describe(undefined, 3)).toBe("3 slab tiles: 60 glint");
    expect(paint.describe("notAdjacent", 3)).toBe("3 slab tiles: 60 glint");
    expect(paint.describe("notEnoughSupplies", 3)).toBe("Not enough glint");
  });
});
