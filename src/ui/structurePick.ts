import { boxSelect, isDragBox, type ScreenPoint, type ScreenRect } from "../render/picking";
import type { PixelPoint, PointerHandlers } from "./canvasPointer";
import type { PickModifiers } from "./selection";
import type { SelectionStore } from "./selectionStore";

export interface StructurePickPorts {
  readonly player: number;
  unitPoints(): readonly ScreenPoint[];
  ownStructureAt(point: PixelPoint): number | undefined;
}

const centreOf = (rect: ScreenRect): PixelPoint => ({
  sx: (rect.x0 + rect.x1) / 2,
  sy: (rect.y0 + rect.y1) / 2,
});

const isPlainClick = (rect: ScreenRect, modifiers: PickModifiers): boolean =>
  !isDragBox(rect) && !modifiers.shift && !modifiers.ctrl;

function structureClicked(
  ports: StructurePickPorts,
  rect: ScreenRect,
  modifiers: PickModifiers,
): number | undefined {
  if (!isPlainClick(rect, modifiers)) return undefined;
  const unitsThere = boxSelect(ports.unitPoints(), rect, { owner: ports.player });
  return unitsThere.length === 0 ? ports.ownStructureAt(centreOf(rect)) : undefined;
}

export function withStructureSelection(
  handlers: PointerHandlers,
  store: SelectionStore,
  ports: StructurePickPorts,
): PointerHandlers {
  return {
    ...handlers,
    select(rect, modifiers) {
      const structure = structureClicked(ports, rect, modifiers);
      if (structure === undefined) handlers.select(rect, modifiers);
      else store.setStructure(structure);
    },
  };
}
