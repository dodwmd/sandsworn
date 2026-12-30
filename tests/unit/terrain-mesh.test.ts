import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Scene } from "@babylonjs/core/scene";
import { createRenderScene } from "../../src/render/renderScene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { buildTerrainGeometry, SLAB_COLOR, TERRAIN_COLORS } from "../../src/render/terrainData";
import { createTerrainMesh, updateGround } from "../../src/render/terrain";

const FLOATS_PER_TILE_COLOR = 16;
const engines: NullEngine[] = [];

function makeScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return createRenderScene(engine);
}

afterEach(() => {
  engines.splice(0).forEach((e) => {
    e.dispose();
  });
});

describe("terrain mesh", () => {
  const terrain = new Uint8Array([0, 1, 2, 1, 2, 0]);

  it("builds a mesh from geometry with up-facing normals", () => {
    const scene = makeScene();
    const geometry = buildTerrainGeometry(3, 2, terrain, new Uint8Array(6));
    const mesh = createTerrainMesh(scene, geometry);
    expect(mesh.getTotalVertices()).toBe(24);
    expect(mesh.getTotalIndices()).toBe(36);
    const normals = mesh.getVerticesData(VertexBuffer.NormalKind) ?? [];
    expect(normals).toHaveLength(72);
    for (let i = 1; i < normals.length; i += 3) expect(normals[i]).toBeCloseTo(1);
  });

  it("refreshes colours in place on updateGround", () => {
    const scene = makeScene();
    const mesh = createTerrainMesh(scene, buildTerrainGeometry(3, 2, terrain, new Uint8Array(6)));
    const bufferBefore = mesh.getVertexBuffer(VertexBuffer.ColorKind);
    const positionsBefore = mesh.getVerticesData(VertexBuffer.PositionKind);
    updateGround(mesh, terrain, new Uint8Array([0, 0, 0, 0, 1, 0]));
    const colors = mesh.getVerticesData(VertexBuffer.ColorKind) ?? [];
    const start = 4 * FLOATS_PER_TILE_COLOR;
    expect(Array.from(colors.slice(start, start + 4))).toEqual(Array.from(SLAB_COLOR));
    expect(mesh.getVerticesData(VertexBuffer.PositionKind)).toEqual(positionsBefore);
    expect(mesh.getVertexBuffer(VertexBuffer.ColorKind)).toBe(bufferBefore);
    expect(scene.meshes).toHaveLength(1);
  });

  it("refuses to refresh a mesh that has no colour buffer", () => {
    const mesh = createTerrainMesh(
      makeScene(),
      buildTerrainGeometry(3, 2, terrain, new Uint8Array(6)),
    );
    mesh.removeVerticesData(VertexBuffer.ColorKind);
    expect(() => {
      updateGround(mesh, terrain, new Uint8Array(6));
    }).toThrow("no colour buffer");
  });

  it("draws a shaded glint tile on the mesh and returns it to sand when emptied", () => {
    const glint = new Uint8Array([2, 0, 0, 0, 0, 0]);
    const mesh = createTerrainMesh(
      makeScene(),
      buildTerrainGeometry(3, 2, glint, new Uint8Array(6)),
    );
    const firstColor = (): number[] =>
      Array.from((mesh.getVerticesData(VertexBuffer.ColorKind) ?? []).slice(0, 4));
    const full = firstColor();
    updateGround(mesh, glint, new Uint8Array(6), {
      amounts: Int32Array.of(5, 0, 0, 0, 0, 0),
      full: new Int32Array(6).fill(10),
    });
    const half = firstColor();
    expect(half).not.toEqual(full);
    updateGround(mesh, glint, new Uint8Array(6), {
      amounts: new Int32Array(6),
      full: new Int32Array(6).fill(10),
    });
    expect(firstColor()).toEqual(Array.from(TERRAIN_COLORS[0]));
  });

  it("rejects a terrain array that does not match the mesh", () => {
    const mesh = createTerrainMesh(
      makeScene(),
      buildTerrainGeometry(3, 2, terrain, new Uint8Array(6)),
    );
    expect(() => {
      updateGround(mesh, new Uint8Array(5), new Uint8Array(5));
    }).toThrow(RangeError);
    expect(() => {
      updateGround(mesh, new Uint8Array(7), new Uint8Array(7));
    }).toThrow(RangeError);
  });
});
