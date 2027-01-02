import type { Dispose } from "../ui/dom";
import { bindRepairKeys } from "./repairControl";
import { bindSellKeys } from "./sellControl";
import type { StructurePorts } from "./structurePorts";

export function bindStructureKeys(ports: StructurePorts, overlayOpen: () => boolean): Dispose {
  const stopSell = bindSellKeys(ports, overlayOpen);
  const stopRepair = bindRepairKeys(ports, overlayOpen);
  return () => {
    stopSell();
    stopRepair();
  };
}
