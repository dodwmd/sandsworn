// @vitest-environment happy-dom
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows } from "./support/snapshotFixtures";
import { stubCanvasContext } from "./support/canvasContext";

const terrain = {
  width: 2,
  height: 1,
  terrain: new Uint8Array(2),
  slab: new Uint8Array(2),
};

beforeEach(() => {
  stubCanvasContext();
});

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

describe("battle view fog failure paths", () => {
  function attempt(onHarness?: (harness: EngineHarness) => void): {
    unsubscribed: ReturnType<typeof vi.fn>;
    scenes: () => number;
  } {
    const harness = engineHarness();
    onHarness?.(harness);
    const unsubscribed = vi.fn();
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    expect(() =>
      startBattleView(harness.engine, canvas, terrain, {
        onFrameError: vi.fn(),
        snapshots: { onSnapshot: () => unsubscribed },
        shapeOf: shapeByWireKind,
      }),
    ).toThrow();
    return { unsubscribed, scenes: () => harness.engine.scenes.length };
  }

  it("releases the scene and the snapshot feed when the fog views cannot mount", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { unsubscribed, scenes } = attempt();
    expect(unsubscribed).toHaveBeenCalledTimes(1);
    expect(scenes()).toBe(0);
    expect(document.querySelector("canvas.minimap")).toBeNull();
  });

  it("removes the minimap when the render loop cannot start", () => {
    const { unsubscribed } = attempt((harness) => {
      harness.runLoop.mockImplementation(() => {
        throw new Error("no loop");
      });
    });
    expect(unsubscribed).toHaveBeenCalledTimes(1);
    expect(document.querySelector("canvas.minimap")).toBeNull();
  });
});
