import type { PixelPoint } from "./canvasPointer";
import { element, type Dispose } from "./dom";
import { overCanvasProbe } from "./overCanvas";
import { placeLabel, type LabelSpot, type PlayArea } from "./placeLabel";

export interface PlacementLabel {
  show(text: string, point: PixelPoint): void;
  hide(): void;
  dispose: Dispose;
}

function canvasOffset(host: HTMLElement, canvas: HTMLElement): LabelSpot {
  const hostBounds = host.getBoundingClientRect();
  const canvasBounds = canvas.getBoundingClientRect();
  return { left: canvasBounds.left - hostBounds.left, top: canvasBounds.top - hostBounds.top };
}

function playArea(canvas: HTMLElement): PlayArea {
  const bounds = canvas.getBoundingClientRect();
  const probe = overCanvasProbe(canvas);
  return {
    width: canvas.clientWidth,
    height: canvas.clientHeight,
    visible: (x, y) => probe(bounds.left + x, bounds.top + y),
  };
}

export function createPlacementLabel(host: HTMLElement, canvas: HTMLElement): PlacementLabel {
  const label = element("div", "ui-placement-label");
  label.setAttribute("role", "status");
  label.hidden = true;
  host.append(label);
  let lastSpot: LabelSpot | undefined;
  return {
    show(text, point) {
      label.textContent = text;
      label.hidden = false;
      const size = { w: label.offsetWidth, h: label.offsetHeight };
      const spot = placeLabel(point, size, playArea(canvas), lastSpot);
      label.hidden = spot === undefined;
      if (!spot) return;
      lastSpot = spot;
      const offset = canvasOffset(host, canvas);
      label.style.left = `${String(offset.left + spot.left)}px`;
      label.style.top = `${String(offset.top + spot.top)}px`;
    },
    hide() {
      label.hidden = true;
    },
    dispose() {
      label.remove();
    },
  };
}
