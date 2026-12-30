import { EntityKind } from "../sim/defs";
import { createMiningNotice } from "./miningNotice";
import type { SnapshotMessage } from "./protocol";
import { createRejectNotice } from "./rejectNotice";
import type { UnitDefLookup } from "./unitDefLookup";

export interface HudNoticeText {
  readonly refusal: string;
  readonly guidance: string;
}

export interface HudNotice {
  observe(snapshot: SnapshotMessage): HudNoticeText;
}

export function createHudNotice(player: number, unitDefOf: UnitDefLookup): HudNotice {
  const rejection = createRejectNotice(player);
  const mining = createMiningNotice(
    player,
    (def) => unitDefOf(def, EntityKind.unit)?.harvest !== undefined,
  );
  return {
    observe(snapshot) {
      return { refusal: rejection.observe(snapshot), guidance: mining.observe(snapshot) };
    },
  };
}
