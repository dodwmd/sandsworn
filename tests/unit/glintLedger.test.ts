import { describe, expect, it, vi } from "vitest";
import {
  applyGlintChanges,
  createGlintLedger,
  fullGlintOf,
  glintAt,
  type GlintLedger,
  mountGlintView,
} from "../../src/game/glintLedger";
import { UNKNOWN_GLINT } from "../../src/shared/terrainCodes";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import type { SnapshotMessage } from "../../src/game/protocol";
import { snapshotOfRows } from "./support/snapshotFixtures";

const SAND = 0;
const ROCK = 1;
const GLINT = 2;
const FULL = new Int32Array(6).fill(50);

function level(): LevelTerrain {
  return {
    width: 3,
    height: 2,
    terrain: Uint8Array.of(SAND, GLINT, GLINT, ROCK, GLINT, SAND),
    slab: new Uint8Array(6),
  };
}

const withGlint = (...pairs: number[]): SnapshotMessage => ({
  ...snapshotOfRows(1, []),
  glint: Int32Array.from(pairs),
});

describe("createGlintLedger", () => {
  it("starts unknown on glint tiles and zero everywhere else", () => {
    const ledger = createGlintLedger(level(), FULL);
    expect(Array.from(ledger.amounts)).toEqual([0, -1, -1, 0, -1, 0]);
    expect(ledger.full).toBe(FULL);
    expect(glintAt(ledger, 1, 0)).toBe(UNKNOWN_GLINT);
  });
});

describe("applyGlintChanges", () => {
  it("records the amount of each reported tile and reports a change", () => {
    const ground = level();
    const ledger = createGlintLedger(ground, FULL);
    expect(applyGlintChanges(ledger, ground, withGlint(1, 30, 4, 12).glint)).toBe(true);
    expect(glintAt(ledger, 1, 0)).toBe(30);
    expect(glintAt(ledger, 1, 1)).toBe(12);
    expect(glintAt(ledger, 2, 0)).toBe(UNKNOWN_GLINT);
    expect(Array.from(ground.terrain)).toEqual([SAND, GLINT, GLINT, ROCK, GLINT, SAND]);
  });

  it("turns a tile that is reported empty into sand at once", () => {
    const ground = level();
    const ledger = createGlintLedger(ground, FULL);
    applyGlintChanges(ledger, ground, withGlint(1, 30).glint);
    applyGlintChanges(ledger, ground, withGlint(1, 0).glint);
    expect(ground.terrain[1]).toBe(SAND);
    expect(glintAt(ledger, 1, 0)).toBe(0);
  });

  it("leaves rock as rock when the tile is reported with no glint", () => {
    const ground = level();
    const ledger = createGlintLedger(ground, FULL);
    applyGlintChanges(ledger, ground, withGlint(3, 0).glint);
    expect(ground.terrain[3]).toBe(ROCK);
  });

  it("reports no change for an empty message or a repeated amount", () => {
    const ground = level();
    const ledger = createGlintLedger(ground, FULL);
    expect(applyGlintChanges(ledger, ground, new Int32Array(0))).toBe(false);
    applyGlintChanges(ledger, ground, withGlint(1, 9).glint);
    expect(applyGlintChanges(ledger, ground, withGlint(1, 9).glint)).toBe(false);
  });

  it("ignores tiles outside the map and a dangling half pair", () => {
    const ground = level();
    const ledger = createGlintLedger(ground, FULL);
    expect(applyGlintChanges(ledger, ground, withGlint(6, 5, -1, 5, 2).glint)).toBe(false);
    expect(Array.from(ledger.amounts)).toEqual([0, -1, -1, 0, -1, 0]);
  });
});

describe("glintAt", () => {
  it("is unknown outside the map", () => {
    const ledger = createGlintLedger(level(), FULL);
    expect(glintAt(ledger, -1, 0)).toBe(UNKNOWN_GLINT);
    expect(glintAt(ledger, 3, 0)).toBe(UNKNOWN_GLINT);
    expect(glintAt(ledger, 0, 2)).toBe(UNKNOWN_GLINT);
  });
});

interface Mounted {
  ground: LevelTerrain;
  ledger: GlintLedger;
  feed: (snapshot: SnapshotMessage) => void;
  redraw: ReturnType<typeof vi.fn>;
  dispose: () => void;
  stop: ReturnType<typeof vi.fn>;
}

describe("mountGlintView", () => {
  function mounted(): Mounted {
    const ground = level();
    const ledger = createGlintLedger(ground, FULL);
    let feed: ((snapshot: SnapshotMessage) => void) | undefined;
    const stop = vi.fn();
    const redraw = vi.fn();
    const dispose = mountGlintView(
      {
        onSnapshot(listener) {
          feed = listener;
          return stop;
        },
      },
      { ledger, level: ground },
      redraw,
    );
    return { ground, ledger, feed: (s: SnapshotMessage) => feed?.(s), redraw, dispose, stop };
  }

  it("redraws the ground once per snapshot that changed an amount", () => {
    const { feed, redraw } = mounted();
    feed(withGlint(1, 30, 4, 12));
    expect(redraw).toHaveBeenCalledTimes(1);
    feed(withGlint(1, 30));
    feed(withGlint());
    expect(redraw).toHaveBeenCalledTimes(1);
  });

  it("stops listening on dispose", () => {
    const { dispose, stop } = mounted();
    dispose();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe("fullGlintOf", () => {
  const tiles = Array.from({ length: 9 }, (_, i) => (i === 4 ? "sand" : "glint")) as (
    "sand" | "glint"
  )[];

  it("is what the level seeds on each tile, which is what a full tile holds", () => {
    const map = { width: 3, height: 3, tiles };
    const field = { x: 1, y: 1, radius: 1, amount: 83 };
    expect(Array.from(fullGlintOf({ map, glintFields: [field] }))).toEqual([
      11, 11, 11, 10, 0, 10, 10, 10, 10,
    ]);
  });

  it("is zero everywhere for a level without glint", () => {
    const map = { width: 3, height: 3, tiles: tiles.map(() => "sand" as const) };
    expect(fullGlintOf({ map, glintFields: [] }).every((amount) => amount === 0)).toBe(true);
  });
});
