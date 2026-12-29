import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Material } from "@babylonjs/core/Materials/material";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { createRenderScene } from "../../src/render/renderScene";
import { createGameScene } from "../../src/render/scene";
import { createEntityLayer } from "../../src/render/entityLayer";
import { entityShape } from "../../src/render/entityShape";

const engines: NullEngine[] = [];

function makeEngine(): NullEngine {
  const engine = new NullEngine();
  engines.push(engine);
  return engine;
}

afterEach(() => {
  engines.splice(0).forEach((e) => {
    e.dispose();
  });
});

describe("render scene pointer events", () => {
  it("lets pointer events fall through to mouse events for the pointer and camera controls", () => {
    const scene = createRenderScene(makeEngine());
    expect(scene.preventDefaultOnPointerDown).toBe(false);
    expect(scene.preventDefaultOnPointerUp).toBe(false);
  });
});

describe("render scene backdrop", () => {
  it("clears to a near-black void so the map edge reads as unexplored, not as sky", () => {
    const { r, g, b, a } = createRenderScene(makeEngine()).clearColor;
    expect(Math.max(r, g, b)).toBeLessThan(0.1);
    expect(a).toBe(1);
  });
});

describe("render scene handedness", () => {
  it("is right-handed before any mesh exists", () => {
    expect(createRenderScene(makeEngine()).useRightHandedSystem).toBe(true);
  });

  it("gives meshes built right after creation the right-handed side orientation", () => {
    const scene = createRenderScene(makeEngine());
    expect(new Mesh("probe", scene).sideOrientation).toBe(Material.ClockWiseSideOrientation);
  });

  it("makes the game scene right-handed with a terrain that is not culled", () => {
    vi.stubGlobal("window", new EventTarget());
    const game = createGameScene({
      engine: makeEngine(),
      canvas: new EventTarget() as HTMLCanvasElement,
      width: 2,
      height: 2,
      terrain: new Uint8Array(4),
      slab: new Uint8Array(4),
    });
    expect(game.scene.useRightHandedSystem).toBe(true);
    expect(game.terrain.sideOrientation).toBe(Material.ClockWiseSideOrientation);
    game.dispose();
    vi.unstubAllGlobals();
  });

  it("builds entity batches with the right-handed side orientation", () => {
    const scene = createRenderScene(makeEngine());
    const layer = createEntityLayer(scene);
    layer.sync(
      { id: [1], x: [0], y: [0], owner: [0], shape: [entityShape("infantry")], moving: [false] },
      0,
    );
    const batches = scene.meshes.filter((m) => m instanceof Mesh);
    expect(batches.length).toBeGreaterThan(0);
    for (const mesh of batches)
      expect(mesh.sideOrientation).toBe(Material.ClockWiseSideOrientation);
    layer.dispose();
  });
});
