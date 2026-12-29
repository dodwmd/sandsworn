import { describe, expect, it } from "vitest";
import { rawGameContent } from "../../src/data/content";
import { loadGameData } from "../../src/data/loader";
import type { SnapshotMessage } from "../../src/game/protocol";
import { selectionView } from "../../src/game/selectionView";
import { createUnitDefLookup } from "../../src/game/unitDefLookup";
import { EntityKind } from "../../src/sim/defs";
import { HarvestState } from "../../src/sim/harvestState";
import { Order } from "../../src/sim/orderState";
import { unitHp } from "../../src/sim/production-math";
import { defIndexOf } from "./support/defIndex";
import { requireFaction } from "./support/shippedData";
import { snapshotOfRows } from "./support/snapshotFixtures";

const data = loadGameData(rawGameContent);
const unitDefOf = createUnitDefLookup(data);
const meridian = requireFaction(data, "meridian");
const TANK = defIndexOf(data, "medium-tank");
const HARVESTER = defIndexOf(data, "harvester");
const YARD = defIndexOf(data, "yard");
const tank = data.units.get("medium-tank");
const harvester = data.units.get("harvester");
if (!tank || !harvester?.harvest) throw new Error("shipped data lacks the tank or harvester");

interface Status {
  hp?: number;
  order?: number;
  state?: number;
  cargo?: number;
}

interface Spec {
  id: number;
  def: number;
  owner?: number;
  kind?: number;
  status?: Status;
}

function snapshot(rows: readonly Spec[]): SnapshotMessage {
  const base = snapshotOfRows(
    1,
    rows.map(({ id, def, owner, kind }) => ({
      id,
      x: id,
      y: id,
      def,
      owner,
      kind: kind ?? EntityKind.unit,
    })),
  );
  const entities = {
    ...base.entities,
    hp: Int32Array.from(rows, (r) => r.status?.hp ?? 1),
    order: Uint8Array.from(rows, (r) => r.status?.order ?? Order.Idle),
    state: Uint8Array.from(rows, (r) => r.status?.state ?? HarvestState.Idle),
    cargo: Int32Array.from(rows, (r) => r.status?.cargo ?? 0),
  };
  return { ...base, entities };
}

describe("selection view", () => {
  it("is empty and hidden for no selection", () => {
    const view = selectionView(snapshot([{ id: 3, def: TANK }]), [], unitDefOf, meridian);
    expect(view.ids).toEqual([]);
    expect(view.panel).toEqual({ count: 0, unit: undefined });
  });

  it("counts only living own units", () => {
    const rows = [
      { id: 3, def: TANK },
      { id: 4, def: TANK },
      { id: 5, def: TANK, owner: 1 },
      { id: 6, def: YARD, kind: EntityKind.structure },
    ];
    const view = selectionView(snapshot(rows), [3, 4, 5, 6, 99], unitDefOf, meridian);
    expect(view.ids).toEqual([3, 4]);
    expect(view.panel.count).toBe(2);
    expect(view.panel.unit).toBeUndefined();
  });

  it("describes a single tank by name, health and order", () => {
    const rows = [{ id: 3, def: TANK, status: { hp: 55, order: Order.Move } }];
    const { panel } = selectionView(snapshot(rows), [3], unitDefOf, meridian);
    expect(panel).toEqual({
      count: 1,
      unit: {
        name: tank.name,
        hp: 55,
        maxHp: unitHp(tank, meridian),
        cargo: undefined,
        order: "Moving",
      },
    });
  });

  it("adds cargo against capacity for a harvester", () => {
    const rows = [{ id: 3, def: HARVESTER, status: { cargo: 30, state: HarvestState.Mining } }];
    const { panel } = selectionView(snapshot(rows), [3], unitDefOf, meridian);
    expect(panel.unit?.cargo).toEqual({ amount: 30, capacity: harvester.harvest?.capacity });
    expect(panel.unit?.order).toBe("Mining glint");
  });

  it.each([
    [Order.Idle, HarvestState.Idle, "Idle"],
    [Order.Idle, HarvestState.ToGlint, "Heading to glint"],
    [Order.Idle, HarvestState.ToRefinery, "Returning to refinery"],
    [Order.Idle, HarvestState.Unloading, "Unloading"],
    [Order.Move, HarvestState.Mining, "Mining glint"],
    [Order.Move, HarvestState.ToGlint, "Heading to glint"],
    [Order.Move, HarvestState.ToRefinery, "Returning to refinery"],
    [Order.Move, HarvestState.Idle, "Moving"],
    [Order.Idle, HarvestState.Waiting, "Waiting for the refinery"],
    [Order.Idle, HarvestState.WaitingForCell, "Waiting for glint"],
    [Order.Idle, HarvestState.LiftedToGlint, "Heading to glint"],
    [Order.Idle, HarvestState.LiftedToRefinery, "Returning to refinery"],
    [Order.Attack, HarvestState.Idle, "Attacking"],
    [Order.AttackMove, HarvestState.Idle, "Attack-moving"],
    [Order.Hold, HarvestState.Idle, "Holding position"],
    [Order.Pickup, HarvestState.Idle, "Picking up"],
    [Order.Drop, HarvestState.Idle, "Dropping off"],
  ])("labels order %i with harvest state %i as %s", (order, state, label) => {
    const rows = [{ id: 3, def: HARVESTER, status: { order, state } }];
    expect(selectionView(snapshot(rows), [3], unitDefOf, meridian).panel.unit?.order).toBe(label);
  });

  it.each([1000, 1350, 1500])(
    "scales the maximum health by the faction modifier %i",
    (permille) => {
      const faction = { ...meridian, modifiers: { ...meridian.modifiers, unitHealth: permille } };
      const rows = [{ id: 3, def: TANK }];
      const { panel } = selectionView(snapshot(rows), [3], unitDefOf, faction);
      expect(panel.unit?.maxHp).toBe(unitHp(tank, faction));
      expect(panel.unit?.maxHp).toBe(Math.floor((tank.hp * permille) / 1000));
    },
  );

  it("does not show harvest states for a tank", () => {
    const rows = [{ id: 3, def: TANK, status: { state: HarvestState.Mining } }];
    expect(selectionView(snapshot(rows), [3], unitDefOf, meridian).panel.unit?.order).toBe("Idle");
  });
});
