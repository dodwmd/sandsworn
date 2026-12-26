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
}

function recordUploads(mesh: Mesh): Upload[] {
  const uploads: Upload[] = [];
  const engine = mesh.getScene().getEngine();
  vi.spyOn(engine, "updateDynamicVertexBuffer").mockImplementation(
    (buffer, _data, _offset, byteLength) => {
      uploads.push({ buffer, byteLength, countAtUpload: mesh.thinInstanceCount });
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

  it("uploads exactly the live instances of each buffer once, after the count is set", () => {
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
