import { REPAIR_KEY } from "../ui/bindings";
import type { Dispose } from "../ui/dom";
import { bindHotkeys } from "../ui/hotkeys";
import type { SellPorts } from "./sellControl";
import { selectedStructureId } from "./structureSelection";

export function repairSelected({ selection, latest, submit }: SellPorts): void {
  const snapshot = latest();
  const structureId = snapshot && selectedStructureId(snapshot, selection);
  if (structureId !== undefined) submit([{ type: "repair", structureId }]);
}

export function bindRepairKeys(ports: SellPorts, overlayOpen: () => boolean): Dispose {
  const repair = (): void => {
    if (!overlayOpen()) repairSelected(ports);
  };
  return bindHotkeys(window, new Map([[REPAIR_KEY, repair]]));
}
