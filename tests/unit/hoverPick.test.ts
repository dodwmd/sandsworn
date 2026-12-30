import { describe, expect, it } from "vitest";
import { entityUnderRay } from "../../src/game/hoverPick";
import { EntityKind } from "../../src/sim/defs";
import { shapeByWireKind } from "./support/kindShapes";
import { snapshotOfRows, type Row } from "./support/snapshotFixtures";

const DOWN = { x: 0, y: -1, z: 0 };

function view(rows: readonly Row[]): Parameters<typeof entityUnderRay>[0] {
  return { snapshot: snapshotOfRows(1, rows), shapeOf: shapeByWireKind };
}

const structure = (id: number, x: number, y: number): Row => ({
  id,
  x,
  y,
  kind: EntityKind.structure,
});
const unit = (id: number, x: number, y: number): Row => ({ id, x, y, kind: EntityKind.unit });

describe("entityUnderRay", () => {
  it("picks a structure by a ray that crosses its roof and lands on ground behind it", () => {
    const rows = [structure(9, 10, 10)];
    const ray = { origin: { x: 11, y: 3, z: 8 }, direction: { x: 0, y: -1, z: 2 } };
    expect(entityUnderRay(view(rows), ray)).toBe(9);
    expect(
      entityUnderRay(view(rows), { origin: { x: 5, y: 5, z: 5 }, direction: DOWN }),
    ).toBeUndefined();
  });

  it("picks a unit by its body, not only by its feet", () => {
    const rows = [unit(4, 6.5, 6.5)];
    const above = { origin: { x: 6.5, y: 0.9, z: 5.2 }, direction: { x: 0, y: -0.2, z: 1 } };
    expect(entityUnderRay(view(rows), above)).toBe(4);
  });

  it("picks a long vehicle turned sideways by a ray 0.6 tiles from its centre", () => {
    const rows = [unit(4, 6.5, 6.5)];
    const ray = { origin: { x: 7.1, y: 0.5, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
    expect(entityUnderRay(view(rows), ray)).toBe(4);
  });

  it("picks the nearest of two things on one ray", () => {
    const nearer = unit(4, 11.5, 9.5);
    const farther = structure(9, 10, 12);
    const ray = { origin: { x: 11.5, y: 0.5, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
    expect(entityUnderRay(view([farther, nearer]), ray)).toBe(4);
    expect(entityUnderRay(view([nearer, farther]), ray)).toBe(4);
  });

  it("returns nothing for an empty snapshot", () => {
    const ray = { origin: { x: 0, y: 5, z: 0 }, direction: { x: 0, y: -1, z: 0 } };
    expect(entityUnderRay(view([]), ray)).toBeUndefined();
  });
});
