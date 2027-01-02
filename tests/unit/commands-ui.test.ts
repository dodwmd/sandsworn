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
type Kind = "infantry" | "harvester" | "air" | "vehicle";
const presets: Record<Kind, Omit<SelectedUnit, "id" | "owner">> = {
  infantry: { armed: true, lifts: false, harvests: false },
  vehicle: { armed: true, lifts: false, harvests: false },
  harvester: { armed: false, lifts: false, harvests: true },
  air: { armed: false, lifts: true, harvests: false },
};
const unit = (
  id: number,
  kind: Kind = "infantry",
  owner = ME,
  traits: Partial<SelectedUnit> = {},
): SelectedUnit => ({ id, owner, ...presets[kind], ...traits });
const ground = (x: number, y: number): ClickTarget => ({ kind: "ground", x, y });
const glint = (x: number, y: number): ClickTarget => ({ kind: "glint", x, y });
const entity = (
  id: number,
  owner: number,
  unitClass?: UnitClass,
  cell: { x: number; y: number } = { x: 6, y: 7 },
): ClickTarget => ({ kind: "entity", id, owner, unitClass, refinery: false, ...cell });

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

  it("unloads only the harvesters at an own refinery, and a selection without one moves", () => {
    const refinery = { ...entity(9, ME), refinery: true } as ClickTarget;
    const mixed = [unit(1), unit(2, "harvester"), unit(3, "harvester"), unit(4)];
    expect(contextOrder(mixed, refinery, ME)).toEqual({ type: "returnCargo", unitIds: [2, 3] });
    expect(contextOrder([unit(1)], refinery, ME)).toEqual({
      type: "move",
      unitIds: [1],
      x: 6,
      y: 7,
    });
  });

  it("moves harvesters onto an own structure that is not a refinery", () => {
    expect(contextOrder([unit(2, "harvester")], entity(9, ME), ME)).toMatchObject({
      type: "move",
    });
  });

  it("does not send harvesters to work from an enemy refinery", () => {
    const enemy = { ...entity(9, 2), refinery: true } as ClickTarget;
    expect(contextOrder([unit(2, "harvester")], enemy, ME)).toMatchObject({ type: "move" });
  });

  it("moves harvesters to a plain ground cell instead of harvesting", () => {
    expect(contextOrder([unit(1, "harvester")], ground(7, 8), ME)).toMatchObject({ type: "move" });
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

  it("moves to the entity cell instead of picking up infantry, itself, or with several units", () => {
    const move = { type: "move", x: 6, y: 7 };
    expect(contextOrder([unit(4, "air")], entity(8, ME, "infantry"), ME)).toMatchObject(move);
    expect(contextOrder([unit(4, "air")], entity(4, ME, "vehicle"), ME)).toMatchObject(move);
    const pair = [unit(4, "air"), unit(5)];
    expect(contextOrder(pair, entity(8, ME, "vehicle"), ME)).toMatchObject(move);
    expect(contextOrder([unit(5)], entity(8, ME, "vehicle"), ME)).toMatchObject(move);
  });

  it("moves to an own structure or unit cell when right-clicked", () => {
    expect(contextOrder([unit(1)], entity(20, ME, undefined, { x: 9, y: 3 }), ME)).toEqual({
      type: "move",
      unitIds: [1],
      x: 9,
      y: 3,
    });
  });

  it("moves to the enemy cell when nothing selected can attack", () => {
    const expected = { type: "move", unitIds: [2], x: 6, y: 7 };
    expect(contextOrder([unit(2, "harvester")], entity(9, 2), ME)).toEqual(expected);
    expect(contextOrder([unit(2, "air")], entity(9, 2), ME)).toEqual(expected);
  });

  it("returns nothing when the entity fallback has a bad cell or no own units", () => {
    expect(
      contextOrder([unit(1, "air")], entity(9, 2, undefined, { x: 1.5, y: 2 }), ME),
    ).toBeUndefined();
    expect(contextOrder([unit(1, "infantry", 2)], entity(9, 2), ME)).toBeUndefined();
  });

  it("attacks with armed units whatever their class", () => {
    const airGun = unit(3, "air", ME, { armed: true });
    expect(contextOrder([airGun], entity(9, 2), ME)).toMatchObject({ type: "attack" });
    const armedHarvester = unit(2, "harvester", ME, { armed: true });
    expect(contextOrder([armedHarvester], entity(9, 2), ME)).toMatchObject({ unitIds: [2] });
    const unarmedInfantry = unit(1, "infantry", ME, { armed: false });
    expect(contextOrder([unarmedInfantry], entity(9, 2), ME)).toMatchObject({ type: "move" });
  });

  it("harvests with any unit that has the harvest trait", () => {
    const odd = unit(2, "vehicle", ME, { harvests: true });
    expect(contextOrder([odd, unit(1)], glint(1, 1), ME)).toMatchObject({
      type: "harvest",
      unitIds: [2],
    });
    const classOnly = unit(3, "harvester", ME, { harvests: false });
    expect(contextOrder([classOnly], glint(1, 1), ME)).toMatchObject({ type: "move" });
  });

  it("lifts with a lone unit that has the lift trait, whatever its class", () => {
    const heli = unit(4, "vehicle", ME, { lifts: true });
    expect(contextOrder([heli], entity(8, ME, "vehicle"), ME)).toMatchObject({
      type: "liftPickup",
    });
    const plainAir = unit(4, "air", ME, { lifts: false });
    expect(contextOrder([plainAir], entity(8, ME, "vehicle"), ME)).toMatchObject({ type: "move" });
  });

  it("sends only own ids in attack when the selection mixes owners", () => {
    const mixed = [unit(1), unit(2, "infantry", 2), unit(3)];
    expect(contextOrder(mixed, entity(9, 2), ME)).toEqual({
      type: "attack",
      unitIds: [1, 3],
      targetId: 9,
    });
  });

  it("sends only own harvesters in harvest when the selection mixes owners", () => {
    const mixed = [unit(1, "harvester"), unit(2, "harvester", 2), unit(3, "harvester")];
    expect(contextOrder(mixed, glint(7, 8), ME)).toEqual({
      type: "harvest",
      unitIds: [1, 3],
      x: 7,
      y: 8,
    });
  });

  it("does not harvest on a fractional glint cell", () => {
    expect(contextOrder([unit(1, "harvester")], glint(7.5, 8), ME)).toBeUndefined();
    expect(contextOrder([unit(1, "harvester")], glint(7, 8.5), ME)).toBeUndefined();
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
    expect(contextOrder([unit(1)], entity(-1, 2), ME)).toMatchObject({ type: "move" });
    expect(contextOrder([unit(1.5)], ground(1, 1), ME)).toBeUndefined();
  });

  it("dedupes repeated ids", () => {
    expect(contextOrder([unit(1), unit(1)], ground(0, 0), ME)).toMatchObject({ unitIds: [1] });
  });

  it("pins the selection limit at 4096", () => {
    expect(MAX_SELECTION).toBe(4096);
    const of = (n: number): SelectedUnit[] => Array.from({ length: n }, (_, i) => unit(i));
    expect(contextOrder(of(4096), ground(1, 1), ME)).toBeDefined();
    expect(contextOrder(of(4097), ground(1, 1), ME)).toBeUndefined();
    expect(
      resolveSelection(
        of(4097).map((u) => u.id),
        (id) => unit(id),
      ),
    ).toEqual([]);
    expect(
      resolveSelection(
        of(4096).map((u) => u.id),
        (id) => unit(id),
      ),
    ).toHaveLength(4096);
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
    expect(resolveSelection([-1, 1.5, Number.NaN], (id) => unit(id))).toEqual([]);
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
    expect(contextOrder([unit(4, "air")], entity(8, ME), ME)).toMatchObject({ type: "move" });
  });

  it("builds attackMove with its own type", () => {
    expect(attackMoveOrder([unit(1)], { x: 1, y: 1 }, ME)?.type).toBe("attackMove");
  });
});

describe("queued orders", () => {
  it("adds the flag to a ground move only when asked", () => {
    expect(contextOrder([unit(1)], ground(3, 4), ME)).not.toHaveProperty("queued");
    expect(contextOrder([unit(1)], ground(3, 4), ME, true)).toEqual({
      type: "move",
      unitIds: [1],
      x: 3,
      y: 4,
      queued: true,
    });
  });

  it("queues an attack on an enemy", () => {
    expect(contextOrder([unit(1)], entity(9, 2), ME, true)).toEqual({
      type: "attack",
      unitIds: [1],
      targetId: 9,
      queued: true,
    });
  });

  it("queues an attack-move", () => {
    expect(attackMoveOrder([unit(1)], { x: 5, y: 6 }, ME, true)).toMatchObject({
      type: "attackMove",
      queued: true,
    });
    expect(attackMoveOrder([unit(1)], { x: 5, y: 6 }, ME)).not.toHaveProperty("queued");
  });

  it("never queues harvest, returnCargo or lift orders", () => {
    const harvester = unit(2, "harvester");
    expect(contextOrder([harvester], glint(7, 8), ME, true)).not.toHaveProperty("queued");
    const refinery = { ...entity(9, ME), refinery: true } as ClickTarget;
    expect(contextOrder([harvester], refinery, ME, true)).not.toHaveProperty("queued");
    expect(contextOrder([unit(4, "air")], entity(8, ME, "vehicle"), ME, true)).not.toHaveProperty(
      "queued",
    );
  });
});
