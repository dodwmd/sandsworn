import type { PixelPoint, PointerHandlers } from "./canvasPointer";

export interface PlacementPorts {
  readonly active: () => boolean;
  readonly hover: (point: PixelPoint) => void;
  readonly drag: (point: PixelPoint) => void;
  readonly confirm: (point: PixelPoint) => void;
  readonly cancel: () => void;
}

export function routePlacement(
  handlers: PointerHandlers,
  placement: PlacementPorts,
): PointerHandlers {
  return {
    preview(rect) {
      if (!placement.active()) handlers.preview(rect);
    },
    select(rect, modifiers) {
      if (!placement.active()) handlers.select(rect, modifiers);
    },
    release(point) {
      if (placement.active()) placement.confirm(point);
      handlers.release?.(point);
    },
    order(point) {
      if (placement.active()) placement.cancel();
      else handlers.order(point);
    },
    drag(point) {
      if (placement.active()) placement.drag(point);
      handlers.drag?.(point);
    },
    hover(point) {
      if (placement.active()) placement.hover(point);
      handlers.hover?.(point);
    },
  };
}
