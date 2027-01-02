import { isDragBox, normalizeRect, type ScreenRect } from "../render/picking";
import type { PickModifiers } from "./selection";
import type { Dispose } from "./dom";
import { isOverCanvas } from "./overCanvas";

export interface PixelPoint {
  readonly sx: number;
  readonly sy: number;
}

export interface OrderModifiers {
  readonly shift: boolean;
  readonly meta: boolean;
}

export interface PointerHandlers {
  preview(rect: ScreenRect | null): void;
  select(rect: ScreenRect, modifiers: PickModifiers): void;
  order(point: PixelPoint, modifiers?: OrderModifiers): void;
  doubleClick?(point: PixelPoint, modifiers: PickModifiers): void;
  hover?(point: PixelPoint): void;
  release?(point: PixelPoint, onCanvas: boolean): void;
  drag?(point: PixelPoint, onCanvas: boolean): void;
  press?(point: PixelPoint): void;
  abort?(): void;
}

const PRIMARY_BUTTON = 0;
const DOUBLE_CLICK_COUNT = 2;

function localPoint(canvas: HTMLElement, event: MouseEvent): PixelPoint {
  const bounds = canvas.getBoundingClientRect();
  return { sx: event.clientX - bounds.left, sy: event.clientY - bounds.top };
}

const rectBetween = (from: PixelPoint, to: PixelPoint): ScreenRect =>
  normalizeRect({ x0: from.sx, y0: from.sy, x1: to.sx, y1: to.sy });

export function bindCanvasPointer(canvas: HTMLElement, handlers: PointerHandlers): Dispose {
  const lifetime = new AbortController();
  const options = { signal: lifetime.signal };
  let origin: PixelPoint | null = null;

  const cancel = (): void => {
    origin = null;
    handlers.preview(null);
  };
  const onDown = (event: MouseEvent): void => {
    if (event.button !== PRIMARY_BUTTON) return;
    origin = localPoint(canvas, event);
    handlers.press?.(origin);
  };
  const onBlur = (): void => {
    cancel();
    handlers.abort?.();
  };
  const onMove = (event: MouseEvent): void => {
    if (!origin) return;
    const at = localPoint(canvas, event);
    const rect = rectBetween(origin, at);
    handlers.drag?.(at, isOverCanvas(canvas, event.clientX, event.clientY));
    handlers.preview(isDragBox(rect) ? rect : null);
  };
  const onUp = (event: MouseEvent): void => {
    if (!origin || event.button !== PRIMARY_BUTTON) return;
    const at = localPoint(canvas, event);
    const rect = rectBetween(origin, at);
    cancel();
    const modifiers = { shift: event.shiftKey, ctrl: event.ctrlKey };
    handlers.select(rect, modifiers);
    if (event.detail === DOUBLE_CLICK_COUNT && !isDragBox(rect)) {
      handlers.doubleClick?.(at, modifiers);
    }
    handlers.release?.(at, isOverCanvas(canvas, event.clientX, event.clientY));
  };
  const onHover = (event: MouseEvent): void => {
    if (!isOverCanvas(canvas, event.clientX, event.clientY)) return;
    handlers.hover?.(localPoint(canvas, event));
  };
  const onContext = (event: MouseEvent): void => {
    event.preventDefault();
    handlers.order(localPoint(canvas, event), { shift: event.shiftKey, meta: event.metaKey });
  };

  canvas.addEventListener("mousedown", onDown, options);
  canvas.addEventListener("mousemove", onHover, options);
  canvas.addEventListener("contextmenu", onContext, options);
  window.addEventListener("mousemove", onMove, options);
  window.addEventListener("mouseup", onUp, options);
  window.addEventListener("blur", onBlur, options);
  return () => {
    lifetime.abort();
  };
}
