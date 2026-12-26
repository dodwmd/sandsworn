// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { startBattleView } from "../../src/game/battleView";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { engineHarness, type EngineHarness } from "./support/engineHarness";

const WIDTH = 6;
const HEIGHT = 4;
const terrain = {
  width: WIDTH,
  height: HEIGHT,
  terrain: new Uint8Array(WIDTH * HEIGHT),
  slab: new Uint8Array(WIDTH * HEIGHT),
};
const harnesses: EngineHarness[] = [];
const onFrameError = vi.fn();

function start(): { harness: EngineHarness; stop: () => void; canvas: HTMLCanvasElement } {
  const harness = engineHarness();
  harnesses.push(harness);
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  return { harness, canvas, stop: startBattleView(harness.engine, canvas, terrain, onFrameError) };
}

function cameraTargetZ(harness: EngineHarness): number | undefined {
  const camera = harness.engine.scenes[0].activeCamera;
  return camera instanceof ArcRotateCamera ? camera.target.z : undefined;
}

function press(code: string): void {
  window.dispatchEvent(new KeyboardEvent("keydown", { code }));
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const { engine } of harnesses.splice(0)) engine.dispose();
  document.body.replaceChildren();
});

describe("startBattleView", () => {
  it("creates one scene with the terrain mesh sized to the map and runs the loop", () => {
    const { harness } = start();
    expect(harness.engine.scenes).toHaveLength(1);
    const mesh = harness.engine.scenes[0].getMeshByName("terrain");
    expect(mesh?.getTotalVertices()).toBe(WIDTH * HEIGHT * 4);
    expect(harness.runLoop).toHaveBeenCalledTimes(1);
  });

  it("moves the camera when a pan key is held and a frame renders", () => {
    const { harness } = start();
    let ms = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => (ms += 50));
    const before = cameraTargetZ(harness);
    press("KeyW");
    harness.frame();
    harness.frame();
    expect(cameraTargetZ(harness)).not.toBe(before);
  });

  it("stops the loop, disposes the scene and unbinds input on stop", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { harness, stop } = start();
    stop();
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
    expect(harness.engine.scenes).toHaveLength(0);
    const removed = remove.mock.calls.map(([type]) => type);
    expect(removed).toEqual(expect.arrayContaining(["keydown", "keyup", "blur", "mousemove"]));
  });

  it("is safe to stop twice", () => {
    const { harness, stop } = start();
    stop();
    expect(() => {
      stop();
    }).not.toThrow();
    expect(harness.stopLoop).toHaveBeenCalledTimes(1);
  });

  it("releases everything when scene creation fails", () => {
    const harness = engineHarness();
    harnesses.push(harness);
    const canvas = document.createElement("canvas");
    const broken = { ...terrain, terrain: new Uint8Array(1) };
    expect(() => startBattleView(harness.engine, canvas, broken, onFrameError)).toThrow();
    expect(harness.engine.scenes).toHaveLength(0);
    expect(harness.runLoop).not.toHaveBeenCalled();
  });

  it("disposes the scene when the render loop cannot start", () => {
    const harness = engineHarness();
    harnesses.push(harness);
    harness.runLoop.mockImplementation(() => {
      throw new Error("loop failed");
    });
    const canvas = document.createElement("canvas");
    expect(() => startBattleView(harness.engine, canvas, terrain, onFrameError)).toThrow(
      "loop failed",
    );
    expect(harness.engine.scenes).toHaveLength(0);
  });
});
