import type { Cell } from "../render/picking";
import type { PixelPoint, PointerHandlers } from "./canvasPointer";
import type { ClickTarget } from "./commands";
import type { SelectionStore } from "./selectionStore";

export interface RallyPorts {
  targetAt(point: PixelPoint): ClickTarget | null;
  setRally(structureId: number, cell: Cell): void;
}

const isOpenGround = (
  target: ClickTarget | null,
): target is ClickTarget & { kind: "ground" | "glint" } =>
  target?.kind === "ground" || target?.kind === "glint";

export function withRallyOrders(
  handlers: PointerHandlers,
  store: SelectionStore,
  ports: RallyPorts,
): PointerHandlers {
  return {
    ...handlers,
    order(point, modifiers) {
      const structure = store.structure;
      if (structure === undefined) {
        handlers.order(point, modifiers);
        return;
      }
      const target = ports.targetAt(point);
      if (isOpenGround(target)) ports.setRally(structure, { x: target.x, y: target.y });
    },
  };
}
