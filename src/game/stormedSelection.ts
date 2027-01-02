import type { FactionDef } from "../data/schema";
import type { SelectionPanelView } from "../ui/selectionPanel";
import type { SelectionStore } from "../ui/selectionStore";
import type { SnapshotMessage } from "./protocol";
import { selectionView } from "./selectionView";
import type { UnitDefLookup } from "./unitDefLookup";

export interface SelectionSource {
  readonly selection: SelectionStore;
  readonly unitDefOf: UnitDefLookup;
  readonly faction: FactionDef;
}

export function selectionPanelOf(
  source: SelectionSource,
  snapshot: SnapshotMessage,
  stormed: ReadonlySet<number>,
): SelectionPanelView {
  const { selection, unitDefOf, faction } = source;
  const { ids, panel } = selectionView(snapshot, selection.units, unitDefOf, faction);
  return { ...panel, stormed: ids.some((id) => stormed.has(id)) };
}
