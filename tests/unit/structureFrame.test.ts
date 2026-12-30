import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Scene } from "@babylonjs/core/scene";
import { afterEach, describe, expect, it } from "vitest";
import { createStructureFrame, FRAME_MARGIN } from "../../src/render/structureFrame";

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

function frameMesh(scene: Scene): Mesh {
  const mesh = scene.getMeshByName("structure-selection") as Mesh | null;
  if (!mesh) throw new Error("no frame mesh");
  return mesh;
}

function extent(mesh: Mesh): { width: number; depth: number } {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind) ?? [];
  const xs = positions.filter((_, index) => index % 3 === 0);
  const zs = positions.filter((_, index) => index % 3 === 2);
  return {
    width: Math.max(...xs) - Math.min(...xs),
    depth: Math.max(...zs) - Math.min(...zs),
  };
}

describe("the structure selection frame", () => {
  it("is invisible until shown", () => {
    const scene = newScene();
    createStructureFrame(scene);
    expect(frameMesh(scene).isVisible).toBe(false);
  });

  it("surrounds the footprint with a margin", () => {
    const scene = newScene();
    const frame = createStructureFrame(scene);
    frame.show({ x: 10, y: 20, w: 3, h: 2 });
    const mesh = frameMesh(scene);
    expect(mesh.isVisible).toBe(true);
    expect(mesh.thinInstanceCount).toBe(1);
    expect(extent(mesh).width).toBeCloseTo(3 + 2 * FRAME_MARGIN, 5);
    expect(extent(mesh).depth).toBeCloseTo(2 + 2 * FRAME_MARGIN, 5);
    expect(mesh.thinInstanceGetWorldMatrices()[0].m[12]).toBeCloseTo(11.5, 5);
    expect(mesh.thinInstanceGetWorldMatrices()[0].m[14]).toBeCloseTo(21, 5);
  });

  it("follows a different footprint", () => {
    const scene = newScene();
    const frame = createStructureFrame(scene);
    frame.show({ x: 0, y: 0, w: 3, h: 3 });
    frame.show({ x: 5, y: 5, w: 2, h: 2 });
    expect(extent(frameMesh(scene)).width).toBeCloseTo(2 + 2 * FRAME_MARGIN, 5);
  });

  it("follows a footprint that only changes in depth", () => {
    const scene = newScene();
    const frame = createStructureFrame(scene);
    frame.show({ x: 0, y: 0, w: 3, h: 3 });
    frame.show({ x: 0, y: 0, w: 3, h: 2 });
    expect(extent(frameMesh(scene)).depth).toBeCloseTo(2 + 2 * FRAME_MARGIN, 5);
  });

  it("hides again and disposes its mesh", () => {
    const scene = newScene();
    const frame = createStructureFrame(scene);
    frame.show({ x: 1, y: 1, w: 2, h: 2 });
    frame.hide();
    expect(frameMesh(scene).isVisible).toBe(false);
    frame.dispose();
    expect(scene.getMeshByName("structure-selection")).toBeNull();
  });
});
