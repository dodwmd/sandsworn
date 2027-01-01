import { LOCAL_PLAYER } from "../shared/localPlayer";
import { EntityKind } from "../sim/defs";
import { HarvestState } from "../sim/harvestState";
import { Order } from "../sim/orderState";
import { ownerFromWire, type SnapshotMessage } from "./protocol";
import type { UnitDefLookup } from "./unitDefLookup";

const isStandingStill = (order: number, state: number): boolean =>
  (order === Order.Idle || order === Order.Hold) && state === HarvestState.Idle;

export function idleHarvesterIds(snapshot: SnapshotMessage, unitDefOf: UnitDefLookup): number[] {
  const { id, owner, def, kind, order, state, carriedBy } = snapshot.entities;
  const ids: number[] = [];
  id.forEach((entityId, row) => {
    const idle = isStandingStill(order[row], state[row]);
    const own = ownerFromWire(owner[row]) === LOCAL_PLAYER && kind[row] === EntityKind.unit;
    if (idle && own && carriedBy[row] < 0 && unitDefOf(def[row], kind[row])?.harvest !== undefined)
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
