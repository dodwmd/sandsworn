import { describe, expect, it } from "vitest";
import type { ClickTarget, SelectedUnit } from "../../src/ui/commands";
import {
  DROP_ON_GROUND_NOTICE,
  liftOrderFor,
  NOT_CARRIABLE_NOTICE,
  type LiftOrder,
} from "../../src/ui/liftInput";

const OWN = 0;
const ENEMY = 1;
const LIFTER = 3;
const TANK = 4;
const VEHICLE = 8;
const CELL = { x: 4, y: 6 };
const lifter: SelectedUnit = { id: LIFTER, owner: OWN, armed: false, lifts: true, harvests: false };
const tank: SelectedUnit = { id: TANK, owner: OWN, armed: true, lifts: false, harvests: false };

type Entity = Extract<ClickTarget, { kind: "entity" }>;
const entity = (owner: number, unitClass: Entity["unitClass"], refinery = false): Entity => ({
  kind: "entity",
  id: VEHICLE,
  owner,
  unitClass,
  refinery,
  ...CELL,
});

const ground: ClickTarget = { kind: "ground", ...CELL };
const glint: ClickTarget = { kind: "glint", ...CELL };
const ownVehicle = entity(OWN, "vehicle");
const enemyVehicle = entity(ENEMY, "vehicle");
const ownInfantry = entity(OWN, "infantry");
const structure = entity(ENEMY, undefined);
const refinery = entity(OWN, undefined, true);

const pickup: LiftOrder = { command: { type: "liftPickup", lifterId: LIFTER, targetId: VEHICLE } };
const drop: LiftOrder = { command: { type: "liftDrop", lifterId: LIFTER, ...CELL } };
const move: LiftOrder = { command: { type: "move", unitIds: [LIFTER], ...CELL } };
const notCarriable: LiftOrder = { refusal: NOT_CARRIABLE_NOTICE };
const setDownOnGround: LiftOrder = { refusal: DROP_ON_GROUND_NOTICE };

type Row = [string, ClickTarget, boolean, LiftOrder | undefined];

const plain: Row[] = [
  ["own vehicle", ownVehicle, false, pickup],
  ["own vehicle while carrying", ownVehicle, true, pickup],
  ["ground", ground, false, undefined],
  ["ground while carrying", ground, true, drop],
  ["glint", glint, false, undefined],
  ["glint while carrying", glint, true, drop],
  ["enemy vehicle", enemyVehicle, false, notCarriable],
  ["own infantry", ownInfantry, false, notCarriable],
  ["structure", structure, false, notCarriable],
  ["refinery", refinery, false, notCarriable],
  ["enemy vehicle while carrying", enemyVehicle, true, setDownOnGround],
  ["structure while carrying", structure, true, setDownOnGround],
];

function order(
  selection: SelectedUnit[],
  target: ClickTarget,
  carrying: boolean,
  meta: boolean,
): LiftOrder | undefined {
  return liftOrderFor(selection, target, { player: OWN, meta, carrying: () => carrying });
}

describe("liftOrderFor with a single lifter", () => {
  it.each(plain)("%s", (_name, target, carrying, expected) => {
    expect(order([lifter], target, carrying, false)).toEqual(expected);
  });

  it.each(plain)("with Meta held, %s is a plain move", (_name, target, carrying) => {
    expect(order([lifter], target, carrying, true)).toEqual(move);
  });
});

describe("liftOrderFor without a single lifter", () => {
  const mixed = [lifter, tank];
  it.each([
    ["an empty selection", []],
    ["a lone tank", [tank]],
    ["a lifter and a tank", mixed],
    ["another player's lifter", [{ ...lifter, owner: ENEMY }]],
  ])("leaves %s to the plain orders", (_name, selection) => {
    for (const [, target, carrying] of plain) {
      expect(order(selection, target, carrying, false)).toBeUndefined();
      expect(order(selection, target, carrying, true)).toBeUndefined();
    }
  });
});
