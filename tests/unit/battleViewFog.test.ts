// @vitest-environment happy-dom
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { idleControls, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows } from "./support/snapshotFixtures";

const terrain = {
  width: 2,
  height: 1,
  terrain: new Uint8Array(2),
  slab: new Uint8Array(2),
};

beforeEach(stubCanvasContext);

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
    controls: idleControls(),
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
});

describe("battle view fog failure paths", () => {
  function attempt(onHarness?: (harness: EngineHarness) => void): {
    unsubscribed: ReturnType<typeof vi.fn>;
    scenes: () => number;
    root: HTMLElement;
  } {
    const harness = engineHarness();
    onHarness?.(harness);
    const unsubscribed = vi.fn();
    const canvas = document.createElement("canvas");
    const controls = idleControls();
    document.body.append(canvas, controls.root);
    expect(() =>
      startBattleView(harness.engine, canvas, terrain, {
        onFrameError: vi.fn(),
        snapshots: { onSnapshot: () => unsubscribed },
        shapeOf: shapeByWireKind,
        controls,
      }),
    ).toThrow();
    return { unsubscribed, scenes: () => harness.engine.scenes.length, root: controls.root };
  }

  it("releases the scene, the feed and the controls when the fog layer cannot mount", () => {
    vi.spyOn(RawTexture, "CreateRGBATexture").mockImplementation(() => {
      throw new Error("no texture");
    });
    const { unsubscribed, scenes, root } = attempt();
    expect(unsubscribed).toHaveBeenCalledTimes(1);
    expect(scenes()).toBe(0);
    expect(root.querySelector(".ui-minimap")).toBeNull();
  });

  it("removes the controls when the render loop cannot start", () => {
    const { unsubscribed, root } = attempt((harness) => {
      harness.runLoop.mockImplementation(() => {
        throw new Error("no loop");
      });
    });
    expect(unsubscribed).toHaveBeenCalledTimes(1);
    expect(root.querySelector(".ui-minimap")).toBeNull();
  });
});
