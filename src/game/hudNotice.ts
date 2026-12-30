import { EntityKind } from "../sim/defs";
import { createMiningNotice } from "./miningNotice";
import type { SnapshotMessage } from "./protocol";
import { createRejectNotice } from "./rejectNotice";
import type { UnitDefLookup } from "./unitDefLookup";

export interface HudNotice {
  observe(snapshot: SnapshotMessage): string;
}

export function createHudNotice(player: number, unitDefOf: UnitDefLookup): HudNotice {
  const rejection = createRejectNotice(player);
  const mining = createMiningNotice(
    player,
    (def) => unitDefOf(def, EntityKind.unit)?.harvest !== undefined,
  );
  return {
    observe(snapshot) {
      const refused = rejection.observe(snapshot);
      const guidance = mining.observe(snapshot);
      return refused === "" ? guidance : refused;
    },
  };
}
