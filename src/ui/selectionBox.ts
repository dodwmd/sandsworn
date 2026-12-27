import type { ScreenRect } from "../render/picking";
import { element, type Dispose } from "./dom";

export interface SelectionBox {
  show(rect: ScreenRect): void;
  hide(): void;
  dispose: Dispose;
}

function canvasOffset(host: HTMLElement, canvas: HTMLElement): { left: number; top: number } {
  const hostBounds = host.getBoundingClientRect();
  const canvasBounds = canvas.getBoundingClientRect();
  return { left: canvasBounds.left - hostBounds.left, top: canvasBounds.top - hostBounds.top };
}

export function createSelectionBox(host: HTMLElement, canvas: HTMLElement): SelectionBox {
  const box = element("div", "ui-selection-box");
  box.hidden = true;
  host.append(box);
  return {
    show({ x0, y0, x1, y1 }) {
      const offset = canvasOffset(host, canvas);
      box.style.left = `${String(offset.left + x0)}px`;
      box.style.top = `${String(offset.top + y0)}px`;
      box.style.width = `${String(x1 - x0)}px`;
      box.style.height = `${String(y1 - y0)}px`;
      box.hidden = false;
    },
    hide() {
      box.hidden = true;
    },
    dispose() {
      box.remove();
    },
  };
}
