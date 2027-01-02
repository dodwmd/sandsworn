import { describe, expect, it } from "vitest";
import { attackMoveOrder, contextOrder } from "../../src/ui/commands";
import type { ClickTarget, SelectedUnit, UnitClass } from "../../src/ui/commands";

const ME = 1;
const unit = (id: number, unitClass: UnitClass = "infantry"): SelectedUnit => ({
  id,
  owner: ME,
  armed: unitClass === "infantry",
  lifts: unitClass === "air",
  harvests: unitClass === "harvester",
});
const ground = (x: number, y: number): ClickTarget => ({ kind: "ground", x, y });
const glint = (x: number, y: number): ClickTarget => ({ kind: "glint", x, y });
const entity = (id: number, owner: number, unitClass?: UnitClass): ClickTarget => ({
  kind: "entity",
  id,
  owner,
  unitClass,
  refinery: false,
  x: 6,
  y: 7,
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
