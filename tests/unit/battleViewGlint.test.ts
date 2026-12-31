// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { idleControls, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows } from "./support/snapshotFixtures";

const WIDTH = 16;
const HEIGHT = 12;
const GLINT_TILE = 5;
const GLINT_CODE = 2;
const SAND_COLOR = [0.875, 0.75, 0.5, 1];
const COLOR_FLOATS_PER_TILE = 16;
const COLOR_SIZE = 4;

const listeners = new Set<(snapshot: SnapshotMessage) => void>();
const harnesses: EngineHarness[] = [];

function startOnGlint(ground: { terrain: Uint8Array }): () => number[] {
  const harness = engineHarness();
  harnesses.push(harness);
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  startBattleView(
    harness.engine,
    canvas,
    { width: WIDTH, height: HEIGHT, slab: new Uint8Array(WIDTH * HEIGHT), ...ground },
    {
      glintFull: new Int32Array(WIDTH * HEIGHT).fill(100),
      onFrameError: vi.fn(),
      focus: { x: 4, y: 4 },
      snapshots: {
        onSnapshot(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
      shapeOf: shapeByWireKind,
      controls: idleControls(),
    },
  );
  const mesh = harness.engine.scenes[0].getMeshByName("terrain");
  return () => {
    const colors = mesh?.getVerticesData("color") ?? [];
    return Array.from(
      colors.slice(
        GLINT_TILE * COLOR_FLOATS_PER_TILE,
        GLINT_TILE * COLOR_FLOATS_PER_TILE + COLOR_SIZE,
      ),
    );
  };
}

const report = (...pairs: number[]): void => {
  for (const listener of listeners) {
    listener({ ...snapshotOfRows(1, []), glint: Int32Array.from(pairs) });
  }
};

beforeEach(stubCanvasContext);

afterEach(() => {
  vi.restoreAllMocks();
  listeners.clear();
  for (const { engine } of harnesses.splice(0)) engine.dispose();
  document.body.replaceChildren();
});

describe("startBattleView glint depletion", () => {
  it("repaints a mined tile sparser, then as sand once it is empty, also for the minimap", () => {
    const terrain = new Uint8Array(WIDTH * HEIGHT);
    terrain[GLINT_TILE] = GLINT_CODE;
    const tileColor = startOnGlint({ terrain });
    const full = tileColor();
    report(GLINT_TILE, 40);
    expect(tileColor()).not.toEqual(full);
    report(GLINT_TILE, 0);
    expect(tileColor()).toEqual(SAND_COLOR);
    expect(terrain[GLINT_TILE]).toBe(0);
  });

  it("keeps a slab laid after the tile was mined in the slab colour, not sand", () => {
    const terrain = new Uint8Array(WIDTH * HEIGHT);
    terrain[GLINT_TILE] = GLINT_CODE;
    const tileColor = startOnGlint({ terrain });
    report(GLINT_TILE, 0);
    for (const listener of listeners) {
      listener({
        ...snapshotOfRows(2, []),
        events: [{ type: "slabPlaced", player: 0, x: GLINT_TILE, y: 0 }],
      });
    }
    expect(tileColor()).not.toEqual(SAND_COLOR);
  });
});
