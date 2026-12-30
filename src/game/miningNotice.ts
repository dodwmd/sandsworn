import { TICKS_PER_SECOND } from "../shared/tickRate";
import { HarvestState } from "../sim/harvestState";
import { ownerFromWire, type SnapshotMessage } from "./protocol";

export const MINING_HINT = "Right-click glint to start mining (scout to find it)";
export const DELIVERY_TEXT = "Replacement harvester arrived: right-click glint to start mining";
export const DELIVERY_NOTICE_TICKS = 8 * TICKS_PER_SECOND;

export interface MiningNotice {
  observe(snapshot: SnapshotMessage): string;
}

interface OwnHarvesters {
  readonly ids: ReadonlySet<number>;
  readonly working: ReadonlySet<number>;
}

function ownHarvesters(
  snapshot: SnapshotMessage,
  player: number,
  isHarvester: (def: number) => boolean,
): OwnHarvesters {
  const { id, owner, def, state } = snapshot.entities;
  const ids = new Set<number>();
  const working = new Set<number>();
  for (let row = 0; row < id.length; row++) {
    if (ownerFromWire(owner[row]) !== player || !isHarvester(def[row])) continue;
    ids.add(id[row]);
    if (state[row] !== HarvestState.Idle) working.add(id[row]);
  }
  return { ids, working };
}

function deliveredTo(snapshot: SnapshotMessage, own: ReadonlySet<number>): number | undefined {
  const event = snapshot.events.find(
    (candidate) => candidate.type === "harvesterDelivered" && own.has(Number(candidate.id)),
  );
  return event === undefined ? undefined : Number(event.id);
}

export function createMiningNotice(
  player: number,
  isHarvester: (def: number) => boolean,
): MiningNotice {
  let hasBeenOrdered = false;
  let delivery: { readonly id: number; readonly at: number } | undefined;
  return {
    observe(snapshot) {
      const own = ownHarvesters(snapshot, player, isHarvester);
      hasBeenOrdered ||= own.working.size > 0;
      const arrived = deliveredTo(snapshot, own.ids);
      if (arrived !== undefined) delivery = { id: arrived, at: snapshot.tick };
      if (delivery !== undefined && own.working.has(delivery.id)) delivery = undefined;
      const waiting = delivery !== undefined && snapshot.tick - delivery.at < DELIVERY_NOTICE_TICKS;
      if (waiting) return DELIVERY_TEXT;
      return own.ids.size > 0 && !hasBeenOrdered ? MINING_HINT : "";
    },
  };
}
