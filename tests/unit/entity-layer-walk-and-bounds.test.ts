import { afterEach, describe, expect, it, vi } from "vitest";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import type { RenderEntities } from "../../src/render/entityLayer";
import {
  bakeWalkCycle,
  bakeWalkNormals,
  frameAt,
  WALK_FRAME_COUNT,
} from "../../src/render/infantry";
import { meshSpec } from "../../src/render/meshes";
import {
  byName,
  disposeHarness,
  entities,
  normalsOf,
  positionsOf,
  setup,
  translationOf,
} from "./support/entityLayerHarness";

const WALK_TILES_PER_TICK = 0.125;

afterEach(disposeHarness);

describe("entity layer culling and bounds", () => {
  const tank = (x: number, y: number): RenderEntities => entities([[1, x, y, 0, 1, false]]);

  it("tracks an entity moved across two syncs in the instance buffer and bounds", () => {
    const { scene, layer } = setup();
    layer.sync(tank(10, 10), 0);
    const mesh = byName(scene, "entity-tank");
    expect(translationOf(mesh, 0)).toEqual([10, 0, 10]);
    layer.sync(tank(20, 5), 1);
    expect(translationOf(mesh, 0)).toEqual([20, 0, 5]);
    const { minimum, maximum } = mesh.getBoundingInfo().boundingBox;
    for (const v of [...minimum.asArray(), ...maximum.asArray()])
      expect(Number.isFinite(v)).toBe(true);
    const world = mesh.getBoundingInfo().boundingBox;
    expect(world.minimumWorld.x).toBeLessThanOrEqual(20);
    expect(world.maximumWorld.x).toBeGreaterThanOrEqual(20);
    expect(world.minimumWorld.z).toBeLessThanOrEqual(5);
    expect(world.maximumWorld.z).toBeGreaterThanOrEqual(5);
    expect(world.minimumWorld.x).toBeGreaterThan(10);
  });

  it("reads the raw matrix buffer because the public world matrix cache goes stale", () => {
    const { scene, layer } = setup();
    layer.sync(tank(10, 10), 0);
    const mesh = byName(scene, "entity-tank");
    const cached = mesh.thinInstanceGetWorldMatrices();
    expect(cached[0]?.getTranslation().asArray()).toEqual([10, 0, 10]);
    layer.sync(tank(20, 5), 1);
    expect(mesh.thinInstanceGetWorldMatrices()[0]?.getTranslation().asArray()).toEqual([10, 0, 10]);
    expect(translationOf(mesh, 0)).toEqual([20, 0, 5]);
  });

  function lookFrom(scene: Scene, target: Vector3): void {
    const camera = new FreeCamera("cam", new Vector3(0, 30, 0), scene);
    camera.setTarget(target);
    scene.activeCamera = camera;
    scene.render();
  }

  it("keeps the mesh active when the camera looks at the instances", () => {
    const { scene, layer } = setup();
    layer.sync(tank(80, 80), 0);
    lookFrom(scene, new Vector3(80, 0, 80));
    expect(scene.getActiveMeshes().data).toContain(byName(scene, "entity-tank"));
  });

  it("culls the mesh when the camera looks away from the instances", () => {
    const { scene, layer } = setup();
    layer.sync(tank(80, 80), 0);
    lookFrom(scene, new Vector3(-80, 0, -80));
    expect(scene.getActiveMeshes().data).not.toContain(byName(scene, "entity-tank"));
  });
});

describe("infantry walk cycle", () => {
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

  it("rewrites the walk vertices only when the frame changes", () => {
    const { scene, layer } = setup();
    layer.sync(entities([walker]), 2);
    const update = vi.spyOn(byName(scene, "entity-infantry"), "updateVerticesData");
    layer.sync(entities([walker]), 2);
    expect(update).not.toHaveBeenCalled();
    layer.sync(entities([walker]), 3);
    expect(update).toHaveBeenCalledWith(VertexBuffer.PositionKind, expect.anything());
    expect(update).toHaveBeenCalledWith(VertexBuffer.NormalKind, expect.anything());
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
