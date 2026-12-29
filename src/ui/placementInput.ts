import type { PixelPoint, PointerHandlers } from "./canvasPointer";

export interface PlacementPorts {
  readonly active: () => boolean;
  readonly hover: (point: PixelPoint) => void;
  readonly press: (point: PixelPoint) => void;
  readonly drag: (point: PixelPoint) => void;
  readonly confirm: (point: PixelPoint) => void;
  readonly cancel: () => void;
  readonly abort: () => void;
}

export function routePlacement(
  handlers: PointerHandlers,
  placement: PlacementPorts,
): PointerHandlers {
  let ownsGesture = false;
  const owns = (): boolean => ownsGesture || placement.active();
  return {
    press(point) {
      ownsGesture = placement.active();
      if (ownsGesture) placement.press(point);
      handlers.press?.(point);
    },
    preview(rect) {
      if (!owns()) handlers.preview(rect);
    },
    select(rect, modifiers) {
      if (!owns()) handlers.select(rect, modifiers);
    },
    release(point) {
      if (owns()) placement.confirm(point);
      ownsGesture = false;
      handlers.release?.(point);
    },
    abort() {
      if (owns()) placement.abort();
      ownsGesture = false;
      handlers.abort?.();
    },
    order(point) {
      if (placement.active()) placement.cancel();
      else handlers.order(point);
    },
    drag(point) {
      if (owns()) placement.drag(point);
      handlers.drag?.(point);
    },
    hover(point) {
      if (placement.active()) placement.hover(point);
      handlers.hover?.(point);
    },
  };
}
