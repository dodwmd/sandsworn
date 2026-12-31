import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import type { GhostCell } from "../../src/render/ghost";
import { createGhostLayer } from "../../src/render/ghostLayer";

const engines: NullEngine[] = [];

function newScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return new Scene(engine);
}

afterEach(() => {
  engines.splice(0).forEach((engine) => {
    engine.dispose();
  });
});

const cell = (x: number, y: number, valid: boolean): GhostCell => ({ x, y, valid });

function translations(scene: Scene, name: string): number[][] {
  const mesh = scene.getMeshByName(name) as Mesh | null;
  const count = mesh?.thinInstanceCount ?? 0;
  const matrices = mesh?.thinInstanceGetWorldMatrices() ?? [];
  return matrices.slice(0, count).map((m) => [m.m[12], m.m[13], m.m[14]]);
}

describe("ghost layer", () => {
  it("starts with nothing drawn", () => {
    const scene = newScene();
    createGhostLayer(scene);
    expect(scene.getMeshByName("ghost-valid")?.isVisible).toBe(false);
    expect(scene.getMeshByName("ghost-invalid")?.isVisible).toBe(false);
  });

  it("draws over the structures standing on the footprint instead of behind them", () => {
    const scene = newScene();
    createGhostLayer(scene);
    for (const name of ["ghost-valid", "ghost-invalid"]) {
      expect(scene.getMeshByName(name)?.renderingGroupId).toBeGreaterThan(0);
    }
  });

  it("draws valid and invalid cells as separate instanced meshes", () => {
    const scene = newScene();
    const layer = createGhostLayer(scene);
    layer.show([cell(3, 4, true), cell(4, 4, true), cell(3, 5, false)]);
    expect(translations(scene, "ghost-valid").map(([x, , z]) => [x, z])).toEqual([
      [3, 4],
      [4, 4],
    ]);
    expect(translations(scene, "ghost-invalid").map(([x, , z]) => [x, z])).toEqual([[3, 5]]);
    expect(scene.getMeshByName("ghost-valid")?.isVisible).toBe(true);
  });

  it("keeps the ghost above the ground and below clicks", () => {
    const scene = newScene();
    const layer = createGhostLayer(scene);
    layer.show([cell(1, 1, true)]);
    const box = scene.getMeshByName("ghost-valid")?.getBoundingInfo().boundingBox;
    expect(box?.minimum.y).toBeGreaterThan(0);
    expect(scene.getMeshByName("ghost-valid")?.isPickable).toBe(false);
  });

  it("replaces the previous cells on each show and hides when emptied", () => {
    const scene = newScene();
    const layer = createGhostLayer(scene);
    layer.show([cell(1, 1, true), cell(2, 1, false)]);
    layer.show([cell(7, 7, false)]);
    expect(translations(scene, "ghost-valid")).toEqual([]);
    expect(scene.getMeshByName("ghost-valid")?.isVisible).toBe(false);
    expect(translations(scene, "ghost-invalid")).toHaveLength(1);
    layer.hide();
    expect(scene.getMeshByName("ghost-invalid")?.isVisible).toBe(false);
  });

  it("grows past its first capacity", () => {
    const scene = newScene();
    const layer = createGhostLayer(scene);
    const many = Array.from({ length: 40 }, (_, i) => cell(i, 0, true));
    layer.show(many);
    expect(translations(scene, "ghost-valid")).toHaveLength(40);
  });

  it("removes both meshes on dispose", () => {
    const scene = newScene();
    const layer = createGhostLayer(scene);
    layer.show([cell(1, 1, true)]);
    layer.dispose();
    expect(scene.getMeshByName("ghost-valid")).toBeNull();
    expect(scene.getMeshByName("ghost-invalid")).toBeNull();
    expect(scene.materials).toHaveLength(0);
  });
});
