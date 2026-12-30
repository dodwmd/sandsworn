// @vitest-environment happy-dom
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import type { SnapshotMessage } from "../../src/game/protocol";
import { IMPACT_SECONDS } from "../../src/render/fireLook";
import { idleControls, stubCanvasContext } from "./support/controlsHooks";
import { engineHarness, type EngineHarness } from "./support/engineHarness";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows } from "./support/snapshotFixtures";

const SIZE = 64;
const terrain = {
  width: SIZE,
  height: SIZE,
  terrain: new Uint8Array(SIZE * SIZE),
  slab: new Uint8Array(SIZE * SIZE),
};
const FRAME_MS = 100;

const listeners = new Set<(snapshot: SnapshotMessage) => void>();
const harnesses: EngineHarness[] = [];

function instances(harness: EngineHarness, name: string): number {
  const found = harness.engine.scenes[0].getMeshByName(name);
  if (!(found instanceof Mesh)) throw new Error(`no mesh ${name}`);
  return found.thinInstanceCount;
}

function startWithClock(): { harness: EngineHarness; advance: () => void } {
  let nowMs = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  const harness = engineHarness();
  harnesses.push(harness);
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  startBattleView(harness.engine, canvas, terrain, {
    glintFull: new Int32Array(0),
    onFrameError: vi.fn(),
    focus: { x: 30, y: 20 },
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
    harness,
    advance: () => {
      nowMs += FRAME_MS;
      harness.frame();
    },
  };
}

beforeEach(stubCanvasContext);

afterEach(() => {
  vi.restoreAllMocks();
  listeners.clear();
  for (const { engine } of harnesses.splice(0)) engine.dispose();
  document.body.replaceChildren();
});

describe("startBattleView fire effects", () => {
  it("shows a shot on the next frame and ages it away through the frame hook", () => {
    const { harness, advance } = startWithClock();
    const shot = { type: "unitFired", id: 1, owner: 0, x: 1.5, y: 1.5, targetX: 4.5, targetY: 1.5 };
    for (const listener of listeners) listener({ ...snapshotOfRows(5, []), events: [shot] });
    advance();
    expect(instances(harness, "tracers-own")).toBe(1);
    expect(instances(harness, "impacts")).toBe(1);
    for (let frame = 0; frame < (IMPACT_SECONDS * 1000) / FRAME_MS + 10; frame++) advance();
    expect(instances(harness, "tracers-own")).toBe(0);
    expect(instances(harness, "impacts")).toBe(0);
  });
});
