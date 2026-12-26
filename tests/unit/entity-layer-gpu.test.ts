import { afterEach, describe, expect, it, vi } from "vitest";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { bakeWalkCycle, frameAt, WALK_FRAME_COUNT } from "../../src/render/infantry";
import { byName, disposeHarness, entities, positionsOf, setup } from "./support/entityLayerHarness";

afterEach(disposeHarness);

const FLOAT_BYTES = 4;
const MATRIX_BYTES = 16 * FLOAT_BYTES;
const WHOLE_BUFFER = undefined;

const tanks = (count: number): ReturnType<typeof entities> =>
  entities(Array.from({ length: count }, (_, i) => [i + 1, i, 0, 0, 1, false] as const));

function vertexBufferOf(mesh: Mesh, kind: string): VertexBuffer {
  const buffer = mesh.getVertexBuffer(kind);
  if (!buffer) throw new Error(`no buffer for ${kind}`);
  return buffer;
}

interface Upload {
  readonly buffer: unknown;
  readonly byteLength: number | undefined;
  readonly countAtUpload: number;
  readonly data: Float32Array;
}

function recordUploads(mesh: Mesh): Upload[] {
  const uploads: Upload[] = [];
  const engine = mesh.getScene().getEngine();
  vi.spyOn(engine, "updateDynamicVertexBuffer").mockImplementation(
    (buffer, data, _offset, byteLength) => {
      uploads.push({
        buffer,
        byteLength,
        countAtUpload: mesh.thinInstanceCount,
        data: Float32Array.from(data as Float32Array),
      });
    },
  );
  return uploads;
}

describe("entity layer GPU upload", () => {
  it("keeps both instance buffers updatable", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(3), 0);
    const tank = byName(scene, "entity-tank");
    expect(vertexBufferOf(tank, "world0").isUpdatable()).toBe(true);
    expect(vertexBufferOf(tank, VertexBuffer.ColorInstanceKind).isUpdatable()).toBe(true);
  });

  it("uploads the live matrices and the whole colour buffer once each, after the count is set", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(3), 0);
    const tank = byName(scene, "entity-tank");
    const uploads = recordUploads(tank);
    layer.sync(tanks(5), 1);
    expect(uploads).toHaveLength(2);
    expect(uploads.map((u) => u.byteLength)).toEqual([5 * MATRIX_BYTES, WHOLE_BUFFER]);
    expect(uploads.map((u) => u.countAtUpload)).toEqual([5, 5]);
    expect(uploads[0]?.buffer).toBe(vertexBufferOf(tank, "world0").getBuffer());
    expect(uploads[1]?.buffer).toBe(
      vertexBufferOf(tank, VertexBuffer.ColorInstanceKind).getBuffer(),
    );
  });

  it("uploads the surviving matrix into slot 0 when the count shrinks from two to one", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(2), 0);
    const tank = byName(scene, "entity-tank");
    const uploads = recordUploads(tank);
    layer.sync(entities([[2, 7, 9, 0, 1, false]]), 1);
    expect(uploads).toHaveLength(2);
    expect(uploads[0]?.byteLength).toBe(1 * MATRIX_BYTES);
    expect(uploads[1]?.byteLength).toBe(WHOLE_BUFFER);
    expect(uploads.map((u) => u.countAtUpload)).toEqual([1, 1]);
    expect(Array.from(uploads[0]?.data.slice(12, 15) ?? [])).toEqual([7, 0, 9]);
  });

  it("hides the mesh and still uploads both buffers whole when the count shrinks to zero", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(2), 0);
    const tank = byName(scene, "entity-tank");
    const uploads = recordUploads(tank);
    layer.sync(entities([]), 1);
    expect(tank.isVisible).toBe(false);
    expect(uploads).toHaveLength(2);
    expect(uploads.map((u) => u.byteLength)).toEqual([WHOLE_BUFFER, WHOLE_BUFFER]);
  });

  it("uploads the regrown matrices after a shrink", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(2), 0);
    layer.sync(entities([[2, 7, 9, 0, 1, false]]), 1);
    const tank = byName(scene, "entity-tank");
    const uploads = recordUploads(tank);
    layer.sync(tanks(3), 2);
    expect(uploads.map((u) => u.byteLength)).toEqual([3 * MATRIX_BYTES, WHOLE_BUFFER]);
    expect(Array.from(uploads[0]?.data.slice(12, 15) ?? [])).toEqual([0, 0, 0]);
    expect(Array.from(uploads[0]?.data.slice(28, 31) ?? [])).toEqual([1, 0, 0]);
  });
});

describe("entity layer fractional ticks", () => {
  it("accepts a fractional tick and picks the walk frame for it", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 4, 0, 0, true]]), 2.5);
    const walker = byName(scene, "entity-infantry");
    const frame = frameAt(2.5, 0.125, WALK_FRAME_COUNT);
    expect(frame).toBe(2);
    expect(Array.from(positionsOf(walker))).toEqual(
      Array.from(bakeWalkCycle(WALK_FRAME_COUNT)[frame] ?? []),
    );
  });
});
