import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import {
  createEntityLayer,
  type EntityLayer,
  type RenderEntities,
} from "../../src/render/entityLayer";
import {
  bakeWalkCycle,
  bakeWalkNormals,
  frameAt,
  WALK_FRAME_COUNT,
} from "../../src/render/infantry";
import { meshSpec, ownerColor, type MeshKind } from "../../src/render/meshes";

const KINDS: readonly MeshKind[] = ["infantry", "tank", "refinery"];
const kindOf = (index: number): MeshKind => KINDS[index] ?? "infantry";
const WALK_TILES_PER_TICK = 0.125;
const COLOR_STRIDE = 4;

const engines: NullEngine[] = [];
const layers: EntityLayer[] = [];

function makeScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return new Scene(engine);
}

function setup(): { scene: Scene; layer: EntityLayer } {
  const scene = makeScene();
  const layer = createEntityLayer(scene, kindOf);
  layers.push(layer);
  return { scene, layer };
}

function entities(
  rows: readonly (readonly [number, number, number, number, number, boolean])[],
): RenderEntities {
  return {
    id: rows.map((r) => r[0]),
    x: rows.map((r) => r[1]),
    y: rows.map((r) => r[2]),
    owner: rows.map((r) => r[3]),
    kind: rows.map((r) => r[4]),
    moving: rows.map((r) => r[5]),
  };
}

function meshes(scene: Scene): Mesh[] {
  return scene.meshes.filter((m) => m instanceof Mesh);
}

function instanceData(mesh: Mesh, kind: string): Float32Array {
  const data = mesh.getVertexBuffer(kind)?.getData();
  if (!(data instanceof Float32Array)) throw new Error(`no instance data for ${kind}`);
  return data;
}

function translationOf(mesh: Mesh, index: number): number[] {
  const matrix = mesh.thinInstanceGetWorldMatrices().at(index);
  if (!matrix) throw new Error(`no instance ${String(index)}`);
  return Array.from(matrix.asArray().slice(12, 15));
}

function colorBuffer(mesh: Mesh): Float32Array {
  return instanceData(mesh, VertexBuffer.ColorInstanceKind);
}

function positionsOf(mesh: Mesh): Float32Array {
  return Float32Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
}

function normalsOf(mesh: Mesh): Float32Array {
  return Float32Array.from(mesh.getVerticesData(VertexBuffer.NormalKind) ?? []);
}

function byName(scene: Scene, prefix: string): Mesh {
  const found = meshes(scene).find((m) => m.name === prefix);
  if (!found) throw new Error(`no mesh ${prefix}`);
  return found;
}

afterEach(() => {
  layers.splice(0).forEach((l) => {
    l.dispose();
  });
  engines.splice(0).forEach((e) => {
    e.dispose();
  });
});

describe("entity layer source meshes", () => {
  it("builds one source mesh per kind from meshSpec and instances the entities", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 2, 3, 0, 1, false],
        [2, 5, 1, 1, 1, false],
        [3, 4, 6, 0, 1, false],
        [4, 7, 2, 1, 2, false],
      ]),
      0,
    );
    expect(meshes(scene)).toHaveLength(2);
    const tank = byName(scene, "entity-tank");
    const spec = meshSpec("tank");
    expect(Array.from(positionsOf(tank))).toEqual(Array.from(spec.positions));
    expect(Array.from(normalsOf(tank))).toEqual(Array.from(spec.normals));
    expect(Array.from(tank.getIndices() ?? [])).toEqual(Array.from(spec.indices));
    expect(tank.thinInstanceCount).toBe(3);
    expect(byName(scene, "entity-refinery").thinInstanceCount).toBe(1);
  });

  it("places map tile (x, y) at world (x, 0, y)", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[9, 11, 3, 0, 1, false]]), 0);
    expect(translationOf(byName(scene, "entity-tank"), 0)).toEqual([11, 0, 3]);
  });

  it("colours each instance from its owner", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 0, 0, 1, 1, false],
        [2, 1, 4, 0, 1, false],
        [3, 2, 5, -1, 1, false],
      ]),
      0,
    );
    const colors = colorBuffer(byName(scene, "entity-tank"));
    [1, 0, -1].forEach((owner, i) => {
      const [r, g, b] = ownerColor(owner);
      expect(Array.from(colors.slice(i * COLOR_STRIDE, i * COLOR_STRIDE + COLOR_STRIDE))).toEqual(
        [r, g, b, 1].map((v) => Math.fround(v)),
      );
    });
  });
});

describe("entity layer lifecycle", () => {
  it("removes entities that vanish and reuses ids that return", () => {
    const { scene, layer } = setup();
    const a = [1, 3, 8, 0, 1, false] as const;
    const b = [2, 6, 2, 1, 1, false] as const;
    layer.sync(entities([a, b]), 0);
    const tank = byName(scene, "entity-tank");
    layer.sync(entities([b]), 1);
    expect(tank.thinInstanceCount).toBe(1);
    expect(translationOf(tank, 0)).toEqual([6, 0, 2]);
    layer.sync(entities([a, b]), 2);
    expect(tank.thinInstanceCount).toBe(2);
    expect(meshes(scene)).toHaveLength(1);
  });

  it("hides a kind whose entities are all gone", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 2, false]]), 0);
    layer.sync(entities([]), 1);
    const refinery = byName(scene, "entity-refinery");
    expect(refinery.thinInstanceCount).toBe(0);
    expect(refinery.isVisible).toBe(false);
  });

  it("shows a kind again when entities return", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 2, false]]), 0);
    layer.sync(entities([]), 1);
    layer.sync(entities([[1, 3, 8, 0, 2, false]]), 2);
    expect(byName(scene, "entity-refinery").isVisible).toBe(true);
  });

  it("uploads both instance buffers to the GPU on every sync", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 1, false]]), 0);
    const tank = byName(scene, "entity-tank");
    const upload = vi.spyOn(tank, "thinInstanceBufferUpdated");
    layer.sync(entities([[1, 4, 8, 1, 1, false]]), 1);
    expect(upload).toHaveBeenCalledWith("matrix");
    expect(upload).toHaveBeenCalledWith(VertexBuffer.ColorInstanceKind);
  });

  it("rejects columns of different lengths", () => {
    const { layer } = setup();
    const ragged = { ...entities([[1, 3, 8, 0, 1, false]]), owner: [] };
    expect(() => {
      layer.sync(ragged, 0);
    }).toThrow(RangeError);
  });

  it("disposes twice safely and rebuilds on the next sync", () => {
    const { scene, layer } = setup();
    layer.sync(entities([[1, 3, 8, 0, 1, true]]), 0);
    layer.dispose();
    layer.dispose();
    expect(meshes(scene)).toHaveLength(0);
    layer.sync(entities([[1, 5, 6, 0, 1, true]]), 1);
    const tank = byName(scene, "entity-tank");
    expect(meshes(scene)).toHaveLength(1);
    expect(translationOf(tank, 0)).toEqual([5, 0, 6]);
  });

  it("applies the walk frame to a walking mesh rebuilt after dispose", () => {
    const { scene, layer } = setup();
    const walker = [1, 4, 9, 0, 0, true] as const;
    layer.sync(entities([walker]), 3);
    layer.dispose();
    layer.sync(entities([walker]), 3);
    const frame = frameAt(3, WALK_TILES_PER_TICK, WALK_FRAME_COUNT);
    expect(Array.from(positionsOf(byName(scene, "entity-infantry")))).toEqual(
      Array.from(bakeWalkCycle(WALK_FRAME_COUNT)[frame] ?? []),
    );
  });

  it("grows the instance buffers and never shrinks them below the live count", () => {
    const { scene, layer } = setup();
    const many = (n: number): RenderEntities =>
      entities(Array.from({ length: n }, (_, i) => [i, i, 2 * i, 0, 1, false] as const));
    const capacity = (): number => {
      const tank = byName(scene, "entity-tank");
      return colorBuffer(tank).length / COLOR_STRIDE;
    };
    layer.sync(many(3), 0);
    const small = capacity();
    expect(small).toBeGreaterThanOrEqual(3);
    layer.sync(many(20), 1);
    const doubled = capacity();
    layer.sync(many(21), 1);
    expect(capacity()).toBe(doubled);
    layer.sync(many(37), 1);
    const large = capacity();
    expect(large).toBeGreaterThanOrEqual(37);
    layer.sync(many(5), 3);
    expect(capacity()).toBe(large);
    const tank = byName(scene, "entity-tank");
    expect(tank.thinInstanceCount).toBe(5);
    expect(tank.thinInstanceGetWorldMatrices()).toHaveLength(5);
  });

  it("disposes every mesh", () => {
    const { scene, layer } = setup();
    layer.sync(
      entities([
        [1, 1, 1, 0, 0, false],
        [2, 1, 1, 0, 1, true],
      ]),
      0,
    );
    layer.dispose();
    expect(meshes(scene)).toHaveLength(0);
  });
});

describe("infantry walk cycle", () => {
  const walker = [1, 4, 9, 0, 0, true] as const;
  const stander = [2, 7, 3, 1, 0, false] as const;

  it("applies the baked frame chosen by frameAt to moving infantry", () => {
    const { scene, layer } = setup();
    const tick = 3;
    const frame = frameAt(tick, WALK_TILES_PER_TICK, WALK_FRAME_COUNT);
    expect(frame).not.toBe(0);
    layer.sync(entities([walker]), tick);
    const walking = byName(scene, "entity-infantry");
    expect(Array.from(positionsOf(walking))).toEqual(
      Array.from(bakeWalkCycle(WALK_FRAME_COUNT)[frame] ?? []),
    );
    expect(Array.from(normalsOf(walking))).toEqual(
      Array.from(bakeWalkNormals(WALK_FRAME_COUNT)[frame] ?? []),
    );
  });

  it("changes frame as ticks advance", () => {
    const { scene, layer } = setup();
    layer.sync(entities([walker]), 2);
    const before = positionsOf(byName(scene, "entity-infantry"));
    layer.sync(entities([walker]), 3);
    expect(positionsOf(byName(scene, "entity-infantry"))).not.toEqual(before);
  });

  it("keeps standing infantry in the rest pose while others walk", () => {
    const { scene, layer } = setup();
    layer.sync(entities([walker, stander]), 3);
    const walking = byName(scene, "entity-infantry");
    const standing = byName(scene, "entity-infantry-idle");
    expect(walking.thinInstanceCount).toBe(1);
    expect(standing.thinInstanceCount).toBe(1);
    expect(translationOf(standing, 0)).toEqual([7, 0, 3]);
    expect(Array.from(positionsOf(standing))).toEqual(Array.from(meshSpec("infantry").positions));
    expect(positionsOf(walking)).not.toEqual(positionsOf(standing));
    for (const tick of [4, 5, 6, 7]) layer.sync(entities([walker, stander]), tick);
    expect(Array.from(positionsOf(standing))).toEqual(Array.from(meshSpec("infantry").positions));
    expect(Array.from(normalsOf(standing))).toEqual(Array.from(meshSpec("infantry").normals));
  });

  it("never animates non-infantry kinds", () => {
    const { scene, layer } = setup();
    const moving = [3, 2, 2, 0, 1, true] as const;
    layer.sync(entities([moving]), 3);
    const tank = byName(scene, "entity-tank");
    const first = positionsOf(tank);
    layer.sync(entities([moving]), 6);
    expect(positionsOf(tank)).toEqual(first);
    expect(Array.from(first)).toEqual(Array.from(meshSpec("tank").positions));
  });
});
