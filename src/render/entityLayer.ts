import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import {
  commitBatch,
  createBatch,
  placeInstance,
  reserve,
  tintInstance,
  type EntityBatch,
} from "./entityBatch";
import { bakeWalkCycle, bakeWalkNormals, frameAt, WALK_FRAME_COUNT } from "./infantry";
import type { MeshKind } from "./meshes";

/** Parallel columns, all the same length; `id` only defines the count and is not drawn. */
export interface RenderEntities {
  readonly id: readonly number[];
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly owner: readonly number[];
  readonly kind: readonly number[];
  readonly moving: readonly boolean[];
}

export interface EntityLayer {
  sync(entities: RenderEntities, tick: number): void;
  dispose(): void;
}

const INFANTRY_TILES_PER_TICK = 0.125;
const WALKING = "infantry";
const STANDING = "infantry-idle";

function batchKey(kind: MeshKind, moving: boolean): string {
  if (kind !== "infantry") return kind;
  return moving ? WALKING : STANDING;
}

function assertAligned(entities: RenderEntities): void {
  const expected = entities.id.length;
  const columns = [entities.x, entities.y, entities.owner, entities.kind, entities.moving];
  if (columns.some((column) => column.length !== expected)) {
    throw new RangeError(`RenderEntities columns must all have length ${String(expected)}`);
  }
}

interface Group {
  readonly batch: EntityBatch;
  count: number;
  cursor: number;
}

interface Grouping {
  readonly groups: Map<string, Group>;
  readonly groupOf: Group[];
}

function groupByKey(
  entities: RenderEntities,
  keyAt: (index: number) => string,
  batchAt: (index: number) => EntityBatch,
): Grouping {
  const groups = new Map<string, Group>();
  const groupOf: Group[] = [];
  for (let i = 0; i < entities.id.length; i++) {
    const key = keyAt(i);
    const group = groups.get(key) ?? { batch: batchAt(i), count: 0, cursor: 0 };
    group.count++;
    groups.set(key, group);
    groupOf.push(group);
  }
  return { groups, groupOf };
}

/**
 * The walking infantry source mesh swaps its position and normal vertex
 * buffers to the baked frame for the tick; all walking infantry share it.
 */
function createWalkAnimator(): (batch: EntityBatch, tick: number) => void {
  const positions = bakeWalkCycle(WALK_FRAME_COUNT);
  const normals = bakeWalkNormals(WALK_FRAME_COUNT);
  return (batch, tick) => {
    const frame = frameAt(tick, INFANTRY_TILES_PER_TICK, WALK_FRAME_COUNT);
    if (frame === batch.appliedFrame) return;
    batch.appliedFrame = frame;
    batch.mesh.updateVerticesData(VertexBuffer.PositionKind, positions[frame] ?? []);
    batch.mesh.updateVerticesData(VertexBuffer.NormalKind, normals[frame] ?? []);
  };
}

export function createEntityLayer(
  scene: Scene,
  kindOf: (kindIndex: number) => MeshKind,
): EntityLayer {
  const batches = new Map<string, EntityBatch>();
  const animate = createWalkAnimator();

  function batchFor(key: string, kind: MeshKind): EntityBatch {
    const existing = batches.get(key);
    if (existing) return existing;
    const created = createBatch(scene, `entity-${key}`, kind);
    batches.set(key, created);
    return created;
  }

  function writeEntities(entities: RenderEntities, { groups, groupOf }: Grouping): void {
    for (const group of groups.values()) reserve(group.batch, group.count);
    for (let i = 0; i < entities.id.length; i++) {
      const group = groupOf[i];
      const slot = group.cursor++;
      placeInstance(group.batch, slot, entities.x[i], entities.y[i]);
      tintInstance(group.batch, slot, entities.owner[i]);
    }
  }

  return {
    sync(entities, tick) {
      assertAligned(entities);
      const kindAt = (i: number): MeshKind => kindOf(entities.kind[i]);
      const keyAt = (i: number): string => batchKey(kindAt(i), entities.moving[i]);
      const batchAt = (i: number): EntityBatch => batchFor(keyAt(i), kindAt(i));
      const grouping = groupByKey(entities, keyAt, batchAt);
      writeEntities(entities, grouping);
      for (const [key, batch] of batches) commitBatch(batch, grouping.groups.get(key)?.count ?? 0);
      const walking = batches.get(WALKING);
      if (walking) animate(walking, tick);
    },
    dispose() {
      for (const batch of batches.values()) batch.mesh.dispose();
      batches.clear();
    },
  };
}
