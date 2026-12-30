import { HUD_COVER_SELECTORS } from "../game/hudCover";

function contains(box: DOMRect, x: number, y: number): boolean {
  return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
}

function hudBoxes(document: Document): DOMRect[] {
  return HUD_COVER_SELECTORS.flatMap((selector) =>
    [...document.querySelectorAll(selector)].map((element) => element.getBoundingClientRect()),
  );
}

export function overCanvasProbe(
  canvas: HTMLElement,
): (clientX: number, clientY: number) => boolean {
  const canvasBox = canvas.getBoundingClientRect();
  const hud = hudBoxes(canvas.ownerDocument);
  return (x, y) => contains(canvasBox, x, y) && !hud.some((box) => contains(box, x, y));
}

export function isOverCanvas(canvas: HTMLElement, clientX: number, clientY: number): boolean {
  return overCanvasProbe(canvas)(clientX, clientY);
}
