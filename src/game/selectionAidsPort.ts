import type { Cell } from "../render/picking";
import { LOCAL_PLAYER } from "../shared/localPlayer";
import type { SelectionAids } from "../ui/selectionAids";
import { groupCentre, sameTypeOnScreen, type PickingView, type Viewport } from "./battlePicking";

export interface SelectionAidsSource {
  view(): PickingView | undefined;
  area(): Viewport;
  centre(cell: Cell): void;
  lastBuilt(): number | undefined;
}

export function createSelectionAids(source: SelectionAidsSource): SelectionAids {
  return {
    sameType(id) {
      const view = source.view();
      return view ? sameTypeOnScreen(view, id, source.area(), LOCAL_PLAYER) : [];
    },
    lastBuilt: () => source.lastBuilt(),
    focus(ids) {
      const view = source.view();
      const cell = view && groupCentre(view, ids);
      if (cell) source.centre(cell);
    },
  };
}
