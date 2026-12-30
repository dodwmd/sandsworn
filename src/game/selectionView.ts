import { EntityKind } from "../sim/defs";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { FactionDef, UnitDef } from "../data/schema";
import { unitHp } from "../sim/production-math";
import type { SelectionPanelView, UnitPanelView } from "../ui/selectionPanel";
import { orderLabel } from "./orderLabel";
import { ownerFromWire, type SnapshotMessage } from "./protocol";
import type { UnitDefLookup } from "./unitDefLookup";

export interface SelectionView {
  readonly ids: readonly number[];
  readonly panel: SelectionPanelView;
}

function rowOfOwnUnit(snapshot: SnapshotMessage, id: number): number | undefined {
  const { entities } = snapshot;
  const row = entities.id.indexOf(id);
  const own = row >= 0 && ownerFromWire(entities.owner[row]) === LOCAL_PLAYER;
  return own && entities.kind[row] === EntityKind.unit ? row : undefined;
}

export function livingOwnUnits(snapshot: SnapshotMessage, ids: readonly number[]): number[] {
  return ids.filter((id) => rowOfOwnUnit(snapshot, id) !== undefined);
}

export function unitPanel(
  snapshot: SnapshotMessage,
  row: number,
  def: UnitDef,
  faction: FactionDef,
): UnitPanelView {
  const { hp, order, state, cargo } = snapshot.entities;
  const capacity = def.harvest?.capacity;
  return {
    name: def.name,
    hp: hp[row],
    maxHp: unitHp(def, faction),
    cargo: capacity === undefined ? undefined : { amount: cargo[row], capacity },
    order: orderLabel(order[row], state[row], def.harvest !== undefined),
  };
}

function singleUnit(
  snapshot: SnapshotMessage,
  id: number,
  unitDefOf: UnitDefLookup,
  faction: FactionDef,
): UnitPanelView | undefined {
  const row = rowOfOwnUnit(snapshot, id);
  const def =
    row === undefined ? undefined : unitDefOf(snapshot.entities.def[row], EntityKind.unit);
  return row === undefined || !def ? undefined : unitPanel(snapshot, row, def, faction);
}

export function selectionView(
  snapshot: SnapshotMessage,
  selected: readonly number[],
  unitDefOf: UnitDefLookup,
  faction: FactionDef,
): SelectionView {
  const ids = livingOwnUnits(snapshot, selected);
  const unit = ids.length === 1 ? singleUnit(snapshot, ids[0], unitDefOf, faction) : undefined;
  return { ids, panel: { count: ids.length, unit } };
}
