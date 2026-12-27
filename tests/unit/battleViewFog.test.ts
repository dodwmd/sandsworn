// @vitest-environment happy-dom
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { engineHarness } from "./support/engineHarness";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows } from "./support/snapshotFixtures";

const terrain = {
  width: 2,
  height: 1,
  terrain: new Uint8Array(2),
  slab: new Uint8Array(2),
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function start(): {
  deliver: (snapshot: SnapshotMessage) => void;
  frame: () => void;
  stop: () => void;
} {
  const harness = engineHarness();
  const listeners = new Set<(snapshot: SnapshotMessage) => void>();
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const stop = startBattleView(harness.engine, canvas, terrain, {
    onFrameError: vi.fn(),
    snapshots: {
      onSnapshot: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    shapeOf: shapeByWireKind,
  });
  return {
    deliver: (snapshot: SnapshotMessage) => {
      listeners.forEach((listener) => {
        listener(snapshot);
      });
    },
    frame: () => {
      harness.frame();
    },
    stop,
  };
}

describe("battle view fog wiring", () => {
  it("feeds the snapshot vis to the fog overlay texture", () => {
    const update = vi.spyOn(RawTexture.prototype, "update");
    const view = start();
    view.deliver({ ...snapshotOfRows(1, []), vis: Uint8Array.from([0, 2]) });
    view.frame();
    const uploaded = update.mock.calls.at(-1)?.[0] as Uint8ClampedArray;
    expect(Array.from(uploaded).filter((_, i) => i % 4 === 3)).toEqual([255, 0]);
  });

  it("mounts a minimap canvas sized to the map and removes it on stop", () => {
    const view = start();
    const minimap = document.querySelector<HTMLCanvasElement>("canvas.minimap");
    expect([minimap?.width, minimap?.height]).toEqual([2, 1]);
    view.stop();
    expect(document.querySelector("canvas.minimap")).toBeNull();
  });
});
