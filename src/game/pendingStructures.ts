import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { ProductionContext } from "./productionItems";
import type { HudRecord, SnapshotMessage } from "./protocol";
import { queuedStructureCount } from "./structureItems";

export interface PendingStructures {
  claim(structureId: string, hud: HudRecord | undefined): boolean;
  observe(snapshot: SnapshotMessage): void;
}

function wasRefused(snapshot: SnapshotMessage): boolean {
  return snapshot.events.some(
    (event) => event.type === "commandRejected" && event.player === LOCAL_PLAYER,
  );
}

export function createPendingStructures(context: ProductionContext): PendingStructures {
  const queuedAtClick = new Map<string, number>();
  return {
    claim(structureId, hud) {
      if (queuedAtClick.has(structureId)) return false;
      const count = hud === undefined ? 0 : queuedStructureCount(context, hud, structureId);
      queuedAtClick.set(structureId, count);
      return true;
    },
    observe(snapshot) {
      const refused = wasRefused(snapshot);
      for (const [structureId, count] of queuedAtClick) {
        if (refused || queuedStructureCount(context, snapshot.hud, structureId) !== count) {
          queuedAtClick.delete(structureId);
        }
      }
    },
  };
}
