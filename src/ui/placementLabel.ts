import type { PixelPoint } from "./canvasPointer";
import { element, type Dispose } from "./dom";

export interface PlacementLabel {
  show(text: string, point: PixelPoint): void;
  hide(): void;
  dispose: Dispose;
}

const CURSOR_GAP = 10;
const ROOM_ABOVE_PX = 40;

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
      label.hidden = false;
      const above = sy >= ROOM_ABOVE_PX;
      const farthest =
        canvas.clientWidth > 0 ? Math.max(0, canvas.clientWidth - label.offsetWidth) : sx;
      label.style.left = `${String(offset.left + Math.min(sx, farthest))}px`;
      label.style.top = `${String(offset.top + sy + (above ? -CURSOR_GAP : CURSOR_GAP * 2))}px`;
      label.style.transform = above ? "translateY(-100%)" : "none";
    },
    hide() {
      label.hidden = true;
    },
    dispose() {
      label.remove();
    },
  };
}
