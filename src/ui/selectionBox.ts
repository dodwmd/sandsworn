import type { ScreenRect } from "../render/picking";
import { element, type Dispose } from "./dom";

export interface SelectionBox {
  show(rect: ScreenRect): void;
  hide(): void;
  dispose: Dispose;
}

export function createSelectionBox(host: HTMLElement): SelectionBox {
  const box = element("div", "ui-selection-box");
  box.hidden = true;
  host.append(box);
  return {
    show({ x0, y0, x1, y1 }) {
      box.style.left = `${String(x0)}px`;
      box.style.top = `${String(y0)}px`;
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
