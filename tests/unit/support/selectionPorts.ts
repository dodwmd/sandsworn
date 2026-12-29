import type { UnitDefLookup } from "../../../src/game/unitDefLookup";
import { SelectionStore } from "../../../src/ui/selectionStore";

export function selectionPorts(): { selection: SelectionStore; unitDefOf: UnitDefLookup } {
  return { selection: new SelectionStore(), unitDefOf: () => undefined };
}
