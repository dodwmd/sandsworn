import { SELL_KEYS } from "../ui/bindings";
import type { Dispose } from "../ui/dom";
import { bindHotkeys } from "../ui/hotkeys";
import type { SelectionStore } from "../ui/selectionStore";
import type { GameCommand, SnapshotMessage } from "./protocol";
import { ownStructureCount, selectedStructureId } from "./structureSelection";

export interface SellPorts {
  readonly selection: SelectionStore;
  readonly latest: () => SnapshotMessage | undefined;
  readonly submit: (commands: readonly GameCommand[]) => void;
}

export function sellSelected({ selection, latest, submit }: SellPorts): void {
  const snapshot = latest();
  const structureId = snapshot && selectedStructureId(snapshot, selection.current);
  if (!snapshot || structureId === undefined || ownStructureCount(snapshot) <= 1) return;
  submit([{ type: "sell", structureId }]);
  selection.set([]);
}

export function bindSellKeys(ports: SellPorts, overlayOpen: () => boolean): Dispose {
  const sell = (): void => {
    if (!overlayOpen()) sellSelected(ports);
  };
  return bindHotkeys(window, new Map(SELL_KEYS.map((code) => [code, sell])));
}
