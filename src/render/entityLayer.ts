import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import { createBatch, fillBatch, type EntityBatch, type Placement } from "./entityBatch";
import { bakeWalkCycle, bakeWalkNormals, frameAt, WALK_FRAME_COUNT } from "./infantry";
import type { MeshKind } from "./meshes";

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

function groupPlacements(
  entities: RenderEntities,
  kindOf: (kindIndex: number) => MeshKind,
): Map<string, Placement[]> {
  const groups = new Map<string, Placement[]>();
  entities.id.forEach((_, i) => {
    const kind = kindOf(entities.kind[i] ?? 0);
    const key = batchKey(kind, entities.moving[i] ?? false);
    const placement = {
      x: entities.x[i] ?? 0,
      y: entities.y[i] ?? 0,
      owner: entities.owner[i] ?? 0,
    };
    groups.set(key, [...(groups.get(key) ?? []), placement]);
  });
  return groups;
}

/**
 * The walking infantry source mesh swaps its position and normal vertex
 * buffers to the baked frame for the tick; all walking infantry share it.
 */
function createWalkAnimator(): (batch: EntityBatch, tick: number) => void {
  const positions = bakeWalkCycle(WALK_FRAME_COUNT);
  const normals = bakeWalkNormals(WALK_FRAME_COUNT);
  let applied = 0;
  return (batch, tick) => {
    const frame = frameAt(tick, INFANTRY_TILES_PER_TICK, WALK_FRAME_COUNT);
    if (frame === applied) return;
    applied = frame;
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

  function batchFor(key: string): EntityBatch {
    const existing = batches.get(key);
    if (existing) return existing;
    const kind = key === WALKING || key === STANDING ? "infantry" : (key as MeshKind);
    const created = createBatch(scene, `entity-${key}`, kind);
    batches.set(key, created);
    return created;
  }

  return {
    sync(entities, tick) {
      const groups = groupPlacements(entities, kindOf);
      for (const key of groups.keys()) batchFor(key);
      for (const [key, batch] of batches) {
        fillBatch(batch, groups.get(key) ?? []);
        if (key === WALKING) animate(batch, tick);
      }
    },
    dispose() {
      for (const batch of batches.values()) batch.mesh.dispose();
      batches.clear();
    },
  };
}
