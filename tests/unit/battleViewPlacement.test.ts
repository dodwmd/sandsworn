// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { PlacementMode } from "../../src/ui/placement";
import { idleControls, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness } from "./support/engineHarness";
import { shapeByWireKind } from "./support/kindShapes";

const SIZE = 6;
const level = {
  width: SIZE,
  height: SIZE,
  terrain: new Uint8Array(SIZE * SIZE),
  slab: new Uint8Array(SIZE * SIZE),
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("battle view placement lifetime", () => {
  it("abandons an unfinished placement when the view stops", () => {
    stubCanvasContext();
    const harness = engineHarness();
    const placement = new PlacementMode(0);
    placement.enterStructure("power", { w: 2, h: 2 });
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const stop = startBattleView(harness.engine, canvas, level, {
      onFrameError: vi.fn(),
      glintFull: new Int32Array(0),
      focus: { x: 3, y: 3 },
      snapshots: {
        onSnapshot: (_listener: (snapshot: SnapshotMessage) => void) => () => undefined,
      },
      shapeOf: shapeByWireKind,
      controls: { ...idleControls(), placement },
    });
    stop();
    expect(placement.state.kind).toBe("idle");
  });
});
