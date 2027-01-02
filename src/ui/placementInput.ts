import type { Dispose } from "./dom";
import type { PixelPoint, PointerHandlers } from "./canvasPointer";

export interface PlacementPorts {
  readonly active: () => boolean;
  readonly hover: (point: PixelPoint) => void;
  readonly press: (point: PixelPoint) => void;
  readonly drag: (point: PixelPoint, onCanvas: boolean) => void;
  readonly confirm: (point: PixelPoint, onCanvas: boolean) => void;
  readonly cancel: () => void;
  readonly abort: () => void;
  readonly onStart: (listener: () => void) => Dispose;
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
    doubleClick(point, modifiers) {
      if (!owns()) handlers.doubleClick?.(point, modifiers);
    },
    release(point, onCanvas) {
      if (owns()) placement.confirm(point, onCanvas);
      ownsGesture = false;
      handlers.release?.(point, onCanvas);
    },
    abort() {
      if (owns()) placement.abort();
      ownsGesture = false;
      handlers.abort?.();
    },
    order(point, modifiers) {
      if (placement.active()) placement.cancel();
      else handlers.order(point, modifiers);
    },
    drag(point, onCanvas) {
      if (owns()) placement.drag(point, onCanvas);
      handlers.drag?.(point, onCanvas);
    },
    hover(point) {
      if (placement.active()) placement.hover(point);
      handlers.hover?.(point);
    },
  };
}
