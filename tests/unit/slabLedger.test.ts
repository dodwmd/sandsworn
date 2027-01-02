import { describe, expect, it, vi } from "vitest";
import type { LevelTerrain } from "../../src/game/levelTerrain";
import type { SnapshotMessage } from "../../src/game/protocol";
import { applySlabEvents, mountSlabView } from "../../src/game/slabLedger";
import { snapshotOfRows } from "./support/snapshotFixtures";

const SIZE = 6;

function level(): LevelTerrain {
  const tiles = SIZE * SIZE;
  return {
    width: SIZE,
    height: SIZE,
    terrain: new Uint8Array(tiles).fill(1),
    slab: new Uint8Array(tiles),
  };
}

const withEvents = (events: SnapshotMessage["events"]): SnapshotMessage => ({
  ...snapshotOfRows(1, []),
  events,
});
const withLayer = (...tiles: number[]): SnapshotMessage => ({
  ...snapshotOfRows(1, []),
  slabs: Int32Array.from(tiles),
});
const placed = (x: number, y: number): SnapshotMessage["events"][number] => ({
  type: "slabPlaced",
  player: 0,
  x,
  y,
});

describe("applySlabEvents", () => {
  it("lays the slab of every slabPlaced event and reports a change", () => {
    const terrain = level();
    expect(applySlabEvents(terrain, withEvents([placed(2, 3), placed(4, 1)]))).toBe(true);
    expect(terrain.slab[3 * SIZE + 2]).toBe(1);
    expect(terrain.slab[1 * SIZE + 4]).toBe(1);
    expect(terrain.slab.reduce((sum, tile) => sum + tile, 0)).toBe(2);
  });

  it("reports no change for other events and for a slab already there", () => {
    const terrain = level();
    terrain.slab[0] = 1;
    expect(applySlabEvents(terrain, withEvents([{ type: "unitDied", id: 1 }]))).toBe(false);
    expect(applySlabEvents(terrain, withEvents([placed(0, 0)]))).toBe(false);
  });

  it("lays the tiles of the snapshot slab layer", () => {
    const terrain = level();
    expect(applySlabEvents(terrain, withLayer(7, 20))).toBe(true);
    expect(terrain.slab[7]).toBe(1);
    expect(terrain.slab[20]).toBe(1);
    expect(applySlabEvents(terrain, withLayer(7))).toBe(false);
  });

  it("ignores a layer tile outside the map", () => {
    const terrain = level();
    expect(applySlabEvents(terrain, withLayer(-1, SIZE * SIZE))).toBe(false);
    expect(terrain.slab.every((tile) => tile === 0)).toBe(true);
  });

  it("ignores a slab at a fractional or non-numeric tile", () => {
    const terrain = level();
    const odd = { type: "slabPlaced", player: 0, x: "1", y: 1 };
    expect(applySlabEvents(terrain, withEvents([placed(1.5, 1), placed(1, 2.5), odd]))).toBe(false);
    expect(terrain.slab.every((tile) => tile === 0)).toBe(true);
  });

  it("ignores a slab outside the map", () => {
    const terrain = level();
    expect(applySlabEvents(terrain, withEvents([placed(SIZE, 0), placed(0, -1)]))).toBe(false);
    expect(terrain.slab.every((tile) => tile === 0)).toBe(true);
  });
});

describe("mountSlabView", () => {
  function mounted(): {
    terrain: LevelTerrain;
    setSlabs: ReturnType<typeof vi.fn>;
    deliver: (snapshot: SnapshotMessage) => void;
    unsubscribe: ReturnType<typeof vi.fn>;
    dispose: () => void;
  } {
    const terrain = level();
    const setSlabs = vi.fn();
    const unsubscribe = vi.fn();
    let listener: ((snapshot: SnapshotMessage) => void) | undefined;
    const source = {
      onSnapshot: (next: (snapshot: SnapshotMessage) => void) => {
        listener = next;
        return unsubscribe;
      },
    };
    const dispose = mountSlabView(source, terrain, { setSlabs });
    return { terrain, setSlabs, deliver: (snapshot) => listener?.(snapshot), unsubscribe, dispose };
  }

  it("redraws the terrain once per snapshot that placed a slab", () => {
    const view = mounted();
    view.deliver(withEvents([placed(1, 1), placed(2, 1)]));
    expect(view.setSlabs).toHaveBeenCalledExactlyOnceWith(view.terrain.terrain, view.terrain.slab);
  });

  it("does not redraw for a snapshot without a new slab", () => {
    const view = mounted();
    view.deliver(withEvents([]));
    expect(view.setSlabs).not.toHaveBeenCalled();
  });

  it("stops listening on dispose", () => {
    const view = mounted();
    view.dispose();
    expect(view.unsubscribe).toHaveBeenCalledOnce();
  });
});
