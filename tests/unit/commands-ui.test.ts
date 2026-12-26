import { describe, expect, it } from "vitest";
import {
  MAX_SELECTION,
  attackMoveOrder,
  contextOrder,
  holdOrder,
  liftDropOrder,
  resolveSelection,
  stopOrder,
} from "../../src/ui/commands";
import type { ClickTarget, SelectedUnit, UnitClass } from "../../src/ui/commands";

const ME = 1;
const unit = (id: number, unitClass: UnitClass = "infantry", owner = ME): SelectedUnit => ({
  id,
  owner,
  unitClass,
});
const ground = (x: number, y: number): ClickTarget => ({ kind: "ground", x, y });
const glint = (x: number, y: number): ClickTarget => ({ kind: "glint", x, y });
const entity = (id: number, owner: number, unitClass?: UnitClass): ClickTarget => ({
  kind: "entity",
  id,
  owner,
  unitClass,
});

describe("contextOrder", () => {
  it("moves the selection to a ground cell, ids sorted", () => {
    expect(contextOrder([unit(5), unit(2)], ground(3, 4), ME)).toEqual({
      type: "move",
      unitIds: [2, 5],
      x: 3,
      y: 4,
    });
  });

  it("attacks an enemy entity", () => {
    expect(contextOrder([unit(2)], entity(9, 2), ME)).toEqual({
      type: "attack",
      unitIds: [2],
      targetId: 9,
    });
  });

  it("leaves unarmed units out of an attack and yields nothing if none are armed", () => {
    const mixed = [unit(1), unit(2, "harvester"), unit(3, "air")];
    expect(contextOrder(mixed, entity(9, 2), ME)).toMatchObject({ unitIds: [1] });
    expect(contextOrder([unit(2, "harvester")], entity(9, 2), ME)).toBeUndefined();
  });

  it("harvests on a glint cell using only the harvesters", () => {
    const mixed = [unit(1), unit(2, "harvester"), unit(3, "harvester")];
    expect(contextOrder(mixed, glint(7, 8), ME)).toEqual({
      type: "harvest",
      unitIds: [2, 3],
      x: 7,
      y: 8,
    });
  });

  it("moves to a glint cell when no harvester is selected", () => {
    expect(contextOrder([unit(1)], glint(7, 8), ME)).toMatchObject({ type: "move" });
  });

  it("picks up an own vehicle with a lone lifter", () => {
    expect(contextOrder([unit(4, "air")], entity(8, ME, "vehicle"), ME)).toEqual({
      type: "liftPickup",
      lifterId: 4,
      targetId: 8,
    });
  });

  it("does not pick up infantry, itself, or with more than one unit selected", () => {
    expect(contextOrder([unit(4, "air")], entity(8, ME, "infantry"), ME)).toBeUndefined();
    expect(contextOrder([unit(4, "air")], entity(4, ME, "vehicle"), ME)).toBeUndefined();
    expect(contextOrder([unit(4, "air"), unit(5)], entity(8, ME, "vehicle"), ME)).toBeUndefined();
    expect(contextOrder([unit(5)], entity(8, ME, "vehicle"), ME)).toBeUndefined();
  });

  it("filters out units the local player does not own", () => {
    const mixed = [unit(1), unit(2, "infantry", 2)];
    expect(contextOrder(mixed, ground(1, 1), ME)).toMatchObject({ unitIds: [1] });
  });

  it("returns nothing for an empty or fully foreign selection", () => {
    expect(contextOrder([], ground(1, 1), ME)).toBeUndefined();
    expect(contextOrder([unit(2, "infantry", 2)], ground(1, 1), ME)).toBeUndefined();
  });

  it("rejects non-integer cells and ids", () => {
    expect(contextOrder([unit(1)], ground(1.5, 1), ME)).toBeUndefined();
    expect(contextOrder([unit(1)], ground(1, Number.NaN), ME)).toBeUndefined();
    expect(contextOrder([unit(1)], entity(-1, 2), ME)).toBeUndefined();
    expect(contextOrder([unit(1.5)], ground(1, 1), ME)).toBeUndefined();
  });

  it("dedupes repeated ids", () => {
    expect(contextOrder([unit(1), unit(1)], ground(0, 0), ME)).toMatchObject({ unitIds: [1] });
  });

  it("fails fast on an oversized selection", () => {
    const huge = Array.from({ length: MAX_SELECTION + 1 }, (_, i) => unit(i));
    expect(contextOrder(huge, ground(1, 1), ME)).toBeUndefined();
    const max = huge.slice(0, MAX_SELECTION);
    expect(contextOrder(max, ground(1, 1), ME)).toBeDefined();
  });
});

describe("hotkey orders", () => {
  it("builds attackMove, stop and holdPosition", () => {
    const sel = [unit(2), unit(1)];
    expect(attackMoveOrder(sel, { x: 5, y: 6 }, ME)).toEqual({
      type: "attackMove",
      unitIds: [1, 2],
      x: 5,
      y: 6,
    });
    expect(stopOrder(sel, ME)).toEqual({ type: "stop", unitIds: [1, 2] });
    expect(holdOrder(sel, ME)).toEqual({ type: "holdPosition", unitIds: [1, 2] });
  });

  it("returns nothing for empty or foreign selections and bad cells", () => {
    expect(stopOrder([], ME)).toBeUndefined();
    expect(holdOrder([unit(1, "infantry", 2)], ME)).toBeUndefined();
    expect(attackMoveOrder([unit(1)], { x: 0.5, y: 0 }, ME)).toBeUndefined();
    expect(attackMoveOrder([], { x: 0, y: 0 }, ME)).toBeUndefined();
  });
});

describe("liftDropOrder", () => {
  it("drops with a lone lifter", () => {
    expect(liftDropOrder([unit(4, "air")], { x: 2, y: 3 }, ME)).toEqual({
      type: "liftDrop",
      lifterId: 4,
      x: 2,
      y: 3,
    });
  });

  it("needs a lone own lifter and an integer cell", () => {
    expect(liftDropOrder([unit(4)], { x: 2, y: 3 }, ME)).toBeUndefined();
    expect(liftDropOrder([unit(4, "air", 2)], { x: 2, y: 3 }, ME)).toBeUndefined();
    expect(liftDropOrder([unit(4, "air")], { x: 2.5, y: 3 }, ME)).toBeUndefined();
  });
});

describe("resolveSelection", () => {
  const world = new Map([1, 2, 3].map((id) => [id, unit(id)]));
  const lookup = (id: number): SelectedUnit | undefined => world.get(id);

  it("drops stale and dead ids, dedupes and sorts", () => {
    expect(resolveSelection([3, 99, 1, 3], lookup).map((u) => u.id)).toEqual([1, 3]);
  });

  it("drops invalid ids and mismatched lookups", () => {
    expect(resolveSelection([-1, 1.5, Number.NaN], lookup)).toEqual([]);
    expect(resolveSelection([1], () => unit(2))).toEqual([]);
  });

  it("is bounded", () => {
    const ids = Array.from({ length: MAX_SELECTION + 1 }, (_, i) => i);
    expect(resolveSelection(ids, (id) => unit(id))).toEqual([]);
  });
});

describe("boundaries and edge cases", () => {
  it("accepts id 0 and a selection of exactly MAX_SELECTION ids", () => {
    expect(stopOrder([unit(0)], ME)).toEqual({ type: "stop", unitIds: [0] });
    const ids = Array.from({ length: MAX_SELECTION }, (_, i) => i);
    expect(resolveSelection(ids, (id) => unit(id))).toHaveLength(MAX_SELECTION);
    expect(contextOrder([unit(1)], entity(0, 2), ME)).toMatchObject({ targetId: 0 });
  });

  it("picks up an own harvester but not an own entity of unknown class", () => {
    expect(contextOrder([unit(4, "air")], entity(8, ME, "harvester"), ME)).toMatchObject({
      type: "liftPickup",
    });
    expect(contextOrder([unit(4, "air")], entity(8, ME), ME)).toBeUndefined();
  });

  it("builds attackMove with its own type", () => {
    expect(attackMoveOrder([unit(1)], { x: 1, y: 1 }, ME)?.type).toBe("attackMove");
  });
});
