import { edgePanInput, type PanInput, type PointerPosition } from "./cameraMath";

const MIDDLE_BUTTON = 1;

export const NO_PAN: PanInput = { right: 0, forward: 0 };

export type Listener =
  | readonly [EventTarget, string, EventListener]
  | readonly [EventTarget, string, EventListener, AddEventListenerOptions];

export interface Tracker<T> {
  readonly listeners: readonly Listener[];
  current: () => T;
  reset: () => void;
}

type EventMapOf<T> = T extends Window ? WindowEventMap : HTMLElementEventMap;

export function listen<
  T extends Window | HTMLElement,
  K extends Extract<keyof EventMapOf<T>, string>,
>(
  target: T,
  type: K,
  handler: (event: EventMapOf<T>[K]) => void,
  options?: AddEventListenerOptions,
): Listener {
  const typed = handler as EventListener;
  return options ? [target, type, typed, options] : [target, type, typed];
}

function addTo([target, type, handler, options]: Listener): void {
  if (options) target.addEventListener(type, handler, options);
  else target.addEventListener(type, handler);
}

function removeFrom([target, type, handler, options]: Listener): void {
  if (options) target.removeEventListener(type, handler, options);
  else target.removeEventListener(type, handler);
}

export function registerListeners(listeners: readonly Listener[]): () => void {
  listeners.forEach(addTo);
  return () => {
    listeners.forEach(removeFrom);
  };
}

export function createKeyTracker(win: Window): Tracker<ReadonlySet<string>> {
  const held = new Set<string>();
  return {
    listeners: [
      listen(win, "keydown", (e: KeyboardEvent) => held.add(e.code)),
      listen(win, "keyup", (e: KeyboardEvent) => held.delete(e.code)),
    ],
    current: () => held,
    reset: () => {
      held.clear();
    },
  };
}

export function createDragTracker(canvas: HTMLElement, win: Window): Tracker<boolean> {
  let dragging = false;
  const onMouseDown = (e: MouseEvent): void => {
    dragging = e.button === MIDDLE_BUTTON;
    if (dragging) e.preventDefault();
  };
  return {
    listeners: [
      listen(canvas, "mousedown", onMouseDown),
      listen(win, "mouseup", () => {
        dragging = false;
      }),
    ],
    current: () => dragging,
    reset: () => {
      dragging = false;
    },
  };
}

export function createEdgeTracker(canvas: HTMLCanvasElement): Tracker<PanInput> {
  let pointer: PointerPosition | null = null;
  const onMove = (e: PointerEvent): void => {
    pointer = e.pointerType === "mouse" ? { x: e.offsetX, y: e.offsetY } : null;
  };
  return {
    listeners: [
      listen(canvas, "pointermove", onMove),
      listen(canvas, "pointerleave", () => {
        pointer = null;
      }),
    ],
    current: () =>
      pointer
        ? edgePanInput(pointer, { width: canvas.clientWidth, height: canvas.clientHeight })
        : NO_PAN,
    reset: () => {
      pointer = null;
    },
  };
}
