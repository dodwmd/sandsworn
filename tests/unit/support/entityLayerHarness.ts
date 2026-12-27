import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { Scene } from "@babylonjs/core/scene";
import { createRenderScene } from "../../../src/render/renderScene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import {
  createEntityLayer,
  type EntityLayer,
  type RenderEntities,
} from "../../../src/render/entityLayer";
import { entityShape, type EntityShape } from "../../../src/render/entityShape";

const SHAPES: readonly EntityShape[] = [
  entityShape("infantry"),
  entityShape("tank"),
  entityShape("refinery"),
];
const shapeOf = (index: number): EntityShape => SHAPES[index] ?? entityShape("infantry");
export const COLOR_STRIDE = 4;
const MATRIX_STRIDE = 16;
const TRANSLATION_OFFSET = 12;

const engines: NullEngine[] = [];
const layers: EntityLayer[] = [];

function makeScene(): Scene {
  const engine = new NullEngine();
  engines.push(engine);
  return createRenderScene(engine);
}

export function setup(): { scene: Scene; layer: EntityLayer } {
  const scene = makeScene();
  const layer = createEntityLayer(scene);
  layers.push(layer);
  return { scene, layer };
}

export function entities(
  rows: readonly (readonly [number, number, number, number, number, boolean])[],
): RenderEntities {
  return {
    id: rows.map((r) => r[0]),
    x: rows.map((r) => r[1]),
    y: rows.map((r) => r[2]),
    owner: rows.map((r) => r[3]),
    shape: rows.map((r) => shapeOf(r[4])),
    moving: rows.map((r) => r[5]),
  };
}

export function meshes(scene: Scene): Mesh[] {
  return scene.meshes.filter((m) => m instanceof Mesh);
}

function instanceData(mesh: Mesh, kind: string): Float32Array {
  const data = mesh.getVertexBuffer(kind)?.getData();
  if (!(data instanceof Float32Array)) throw new Error(`no instance data for ${kind}`);
  return data;
}

interface ThinInstanceStorage {
  readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array | null };
}

export function matrixData(mesh: Mesh): Float32Array {
  const data = (mesh as unknown as ThinInstanceStorage)._thinInstanceDataStorage.matrixData;
  if (!data) throw new Error("no instance matrices");
  return data;
}

export function translationOf(mesh: Mesh, index: number): number[] {
  const data = matrixData(mesh);
  const base = index * MATRIX_STRIDE + TRANSLATION_OFFSET;
  if (base + 3 > data.length) throw new Error(`no instance ${String(index)}`);
  return Array.from(data.slice(base, base + 3));
}

export function colorBuffer(mesh: Mesh): Float32Array {
  return instanceData(mesh, VertexBuffer.ColorInstanceKind);
}

export function positionsOf(mesh: Mesh): Float32Array {
  return Float32Array.from(mesh.getVerticesData(VertexBuffer.PositionKind) ?? []);
}

export function normalsOf(mesh: Mesh): Float32Array {
  return Float32Array.from(mesh.getVerticesData(VertexBuffer.NormalKind) ?? []);
}

export function byName(scene: Scene, prefix: string): Mesh {
  const found = meshes(scene).find((m) => m.name === prefix);
  if (!found) throw new Error(`no mesh ${prefix}`);
  return found;
}

export function disposeHarness(): void {
  layers.splice(0).forEach((l) => {
    l.dispose();
  });
  engines.splice(0).forEach((e) => {
    e.dispose();
  });
}
