import { LOCAL_PLAYER } from "../shared/localPlayer";
import { EntityKind } from "../sim/defs";
import { HarvestState } from "../sim/harvestState";
import { Order } from "../sim/orderState";
import { ownerFromWire, type SnapshotMessage } from "./protocol";
import type { UnitDefLookup } from "./unitDefLookup";

const isStandingStill = (order: number, state: number): boolean =>
  (order === Order.Idle || order === Order.Hold) && state === HarvestState.Idle;

function carriedIds(snapshot: SnapshotMessage, unitDefOf: UnitDefLookup): Set<number> {
  const { def, kind, cargo } = snapshot.entities;
  const carried = new Set<number>();
  cargo.forEach((passenger, row) => {
    if (passenger > 0 && unitDefOf(def[row], kind[row])?.lift !== undefined) {
      carried.add(passenger);
    }
  });
  return carried;
}

export function idleHarvesterIds(snapshot: SnapshotMessage, unitDefOf: UnitDefLookup): number[] {
  const { id, owner, def, kind, order, state } = snapshot.entities;
  const carried = carriedIds(snapshot, unitDefOf);
  const ids: number[] = [];
  id.forEach((entityId, row) => {
    const idle = isStandingStill(order[row], state[row]);
    const own = ownerFromWire(owner[row]) === LOCAL_PLAYER && kind[row] === EntityKind.unit;
    if (
      idle &&
      own &&
      !carried.has(entityId) &&
      unitDefOf(def[row], kind[row])?.harvest !== undefined
    )
      ids.push(entityId);
  });
  return ids.sort((a, b) => a - b);
}

export function nextIdleHarvester(
  ids: readonly number[],
  after: number | undefined,
): number | undefined {
  return ids.find((id) => after === undefined || id > after) ?? ids.at(0);
}
