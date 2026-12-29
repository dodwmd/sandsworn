import type { PixelPoint } from "./canvasPointer";
import { element, type Dispose } from "./dom";

export interface PlacementLabel {
  show(text: string, point: PixelPoint): void;
  hide(): void;
  dispose: Dispose;
}

const CURSOR_GAP = 16;

function canvasOffset(host: HTMLElement, canvas: HTMLElement): { left: number; top: number } {
  const hostBounds = host.getBoundingClientRect();
  const canvasBounds = canvas.getBoundingClientRect();
  return { left: canvasBounds.left - hostBounds.left, top: canvasBounds.top - hostBounds.top };
}

export function createPlacementLabel(host: HTMLElement, canvas: HTMLElement): PlacementLabel {
  const label = element("div", "ui-placement-label");
  label.setAttribute("role", "status");
  label.hidden = true;
  host.append(label);
  return {
    show(text, { sx, sy }) {
      const offset = canvasOffset(host, canvas);
      label.textContent = text;
      label.style.left = `${String(offset.left + sx + CURSOR_GAP)}px`;
      label.style.top = `${String(offset.top + sy + CURSOR_GAP)}px`;
      label.hidden = false;
    },
    hide() {
      label.hidden = true;
    },
    dispose() {
      label.remove();
    },
  };
}
