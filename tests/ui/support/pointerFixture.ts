const CANVAS_LEFT = 10;
const CANVAS_TOP = 20;

export function sizedElement<K extends "canvas" | "div">(
  tag: K,
  width: number,
  height: number,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.getBoundingClientRect = () =>
    ({ left: CANVAS_LEFT, top: CANVAS_TOP, width, height }) as DOMRect;
  document.body.append(element);
  return element;
}

export function createCanvas(): HTMLCanvasElement {
  return sizedElement("canvas", 800, 600);
}

export interface MouseOptions {
  button?: number;
  shiftKey?: boolean;
  ctrlKey?: boolean;
}

export function mouse(
  target: EventTarget,
  type: string,
  [localX, localY]: readonly [number, number],
  options: MouseOptions = {},
): MouseEvent {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: localX + CANVAS_LEFT,
    clientY: localY + CANVAS_TOP,
    ...options,
  });
  target.dispatchEvent(event);
  return event;
}

export function typeKey(
  key: string,
  code = "Unidentified",
  options: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    code,
    bubbles: true,
    cancelable: true,
    ...options,
  });
  window.dispatchEvent(event);
  return event;
}

export function press(code: string, options: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true, ...options });
  window.dispatchEvent(event);
  return event;
}
