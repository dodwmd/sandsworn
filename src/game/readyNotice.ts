import type { DefLookup } from "../sim/defs";
import { createHeldNotice, type HeldNotice } from "./heldNotice";
import type { SnapshotMessage } from "./protocol";

function readyItemIds(snapshot: SnapshotMessage, player: number): number[] {
  const ids: unknown[] = snapshot.events.flatMap((event) =>
    event.type === "structureReady" && event.player === player ? [event.itemId] : [],
  );
  return ids.filter((id) => typeof id === "number");
}

function readyText(defs: DefLookup, snapshot: SnapshotMessage, player: number): string | undefined {
  const names = readyItemIds(snapshot, player).flatMap((itemId) => {
    const entry = snapshot.hud.queue.find((queued) => queued.id === itemId);
    return defs.structureAt(entry?.def ?? -1)?.name ?? [];
  });
  const latest = names.at(-1);
  return latest === undefined ? undefined : `${latest} ready: click to place`;
}

export function createReadyNotice(defs: DefLookup, player: number): HeldNotice {
  return createHeldNotice((snapshot) => readyText(defs, snapshot, player));
}
