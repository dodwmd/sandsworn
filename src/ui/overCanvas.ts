import { HUD_COVER_SELECTORS } from "../game/hudCover";

function contains(box: DOMRect, x: number, y: number): boolean {
  return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
}

function underHud(document: Document, x: number, y: number): boolean {
  return HUD_COVER_SELECTORS.some((selector) =>
    [...document.querySelectorAll(selector)].some((element) =>
      contains(element.getBoundingClientRect(), x, y),
    ),
  );
}

export function isOverCanvas(canvas: HTMLElement, clientX: number, clientY: number): boolean {
  return (
    contains(canvas.getBoundingClientRect(), clientX, clientY) &&
    !underHud(canvas.ownerDocument, clientX, clientY)
  );
}
