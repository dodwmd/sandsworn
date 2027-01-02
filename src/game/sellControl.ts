import { SELL_KEYS } from "../ui/bindings";
import type { Dispose } from "../ui/dom";
import { bindHotkeys } from "../ui/hotkeys";
import type { StructurePorts } from "./structurePorts";
import { ownStructureCount, selectedStructureId } from "./structureSelection";

export function sellSelected({ selection, latest, submit }: StructurePorts): void {
  const snapshot = latest();
  const structureId = snapshot && selectedStructureId(snapshot, selection);
  if (!snapshot || structureId === undefined || ownStructureCount(snapshot) <= 1) return;
  submit([{ type: "sell", structureId }]);
  selection.set([]);
}

export function bindSellKeys(ports: StructurePorts, overlayOpen: () => boolean): Dispose {
  const sell = (): void => {
    if (!overlayOpen()) sellSelected(ports);
  };
  return bindHotkeys(window, new Map(SELL_KEYS.map((code) => [code, sell])));
}
