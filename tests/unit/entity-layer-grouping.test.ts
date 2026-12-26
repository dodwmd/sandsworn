import { afterEach, describe, expect, it } from "vitest";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { INITIAL_CAPACITY } from "../../src/render/entityBatch";
import type { RenderEntities } from "../../src/render/entityLayer";
import { ownerColor } from "../../src/render/meshes";
import {
  byName,
  COLOR_STRIDE,
  colorBuffer,
  disposeHarness,
  entities,
  meshes,
  setup,
  translationOf,
} from "./support/entityLayerHarness";

afterEach(disposeHarness);

type Row = readonly [number, number, number, number, number, boolean];
const INFANTRY = 0;
const TANK = 1;
const REFINERY = 2;

function expectSlot(mesh: Mesh, slot: number, row: readonly [number, number, number]): void {
  const [x, y, owner] = row;
  expect(translationOf(mesh, slot)).toEqual([x, 0, y]);
  const [r, g, b] = ownerColor(owner);
  const at = slot * COLOR_STRIDE;
  expect(Array.from(colorBuffer(mesh).slice(at, at + COLOR_STRIDE))).toEqual(
    [r, g, b, 1].map((v) => Math.fround(v)),
  );
}

describe("entity layer grouping of mixed kinds", () => {
  it("keeps every entity in its own kind batch and in input order", () => {
    const { scene, layer } = setup();
    const rows: Row[] = [
      [1, 10, 11, 0, TANK, false],
      [2, 20, 21, 1, REFINERY, false],
      [3, 30, 31, 2, TANK, false],
      [4, 40, 41, -1, INFANTRY, false],
    ];
    layer.sync(entities(rows), 0);
    const tank = byName(scene, "entity-tank");
    expect(tank.thinInstanceCount).toBe(2);
    expectSlot(tank, 0, [10, 11, 0]);
    expectSlot(tank, 1, [30, 31, 2]);
    const refinery = byName(scene, "entity-refinery");
    expect(refinery.thinInstanceCount).toBe(1);
    expectSlot(refinery, 0, [20, 21, 1]);
    const idle = byName(scene, "entity-infantry-idle");
    expect(idle.thinInstanceCount).toBe(1);
    expectSlot(idle, 0, [40, 41, -1]);
    expect(meshes(scene).some((m) => m.name === "entity-infantry")).toBe(false);
  });

  it("keeps slots correct when the kinds interleave in another order", () => {
    const { scene, layer } = setup();
    const rows: Row[] = [
      [1, 10, 11, 2, REFINERY, false],
      [2, 20, 21, 0, INFANTRY, true],
      [3, 30, 31, 1, TANK, false],
      [4, 40, 41, -1, TANK, false],
      [5, 50, 51, 0, REFINERY, false],
    ];
    layer.sync(entities(rows), 0);
    const refinery = byName(scene, "entity-refinery");
    expect(refinery.thinInstanceCount).toBe(2);
    expectSlot(refinery, 0, [10, 11, 2]);
    expectSlot(refinery, 1, [50, 51, 0]);
    const walking = byName(scene, "entity-infantry");
    expect(walking.thinInstanceCount).toBe(1);
    expectSlot(walking, 0, [20, 21, 0]);
    const tank = byName(scene, "entity-tank");
    expect(tank.thinInstanceCount).toBe(2);
    expectSlot(tank, 0, [30, 31, 1]);
    expectSlot(tank, 1, [40, 41, -1]);
  });
});

describe("entity layer capacity", () => {
  const tanks = (n: number): RenderEntities =>
    entities(Array.from({ length: n }, (_, i) => [i, i, 2 * i + 1, 0, TANK, false] as const));

  it("starts at sixteen instances", () => {
    expect(INITIAL_CAPACITY).toBe(16);
  });

  it("holds exactly the initial capacity without growing", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(16), 0);
    const tank = byName(scene, "entity-tank");
    expect(colorBuffer(tank).length / COLOR_STRIDE).toBe(16);
    expect(translationOf(tank, 15)).toEqual([15, 0, 31]);
  });

  it("doubles for the instance just past the initial capacity", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(17), 0);
    const tank = byName(scene, "entity-tank");
    expect(colorBuffer(tank).length / COLOR_STRIDE).toBe(32);
    expect(tank.thinInstanceCount).toBe(17);
    expect(translationOf(tank, 16)).toEqual([16, 0, 33]);
  });

  it("doubles again past thirty-two instances", () => {
    const { scene, layer } = setup();
    layer.sync(tanks(17), 0);
    layer.sync(tanks(33), 1);
    const tank = byName(scene, "entity-tank");
    expect(colorBuffer(tank).length / COLOR_STRIDE).toBe(64);
    expect(translationOf(tank, 32)).toEqual([32, 0, 65]);
  });

  it.each([
    [0, 40],
    [3, 100],
  ])("grows from %i to %i tanks in one sync past a plain doubling", (before, count) => {
    const { scene, layer } = setup();
    if (before > 0) layer.sync(tanks(before), 0);
    layer.sync(tanks(count), 1);
    const tank = byName(scene, "entity-tank");
    expect(colorBuffer(tank).length / COLOR_STRIDE).toBeGreaterThanOrEqual(count);
    expectSlot(tank, count - 1, [count - 1, 2 * (count - 1) + 1, 0]);
  });
});
