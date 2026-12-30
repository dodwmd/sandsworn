import type { PixelPoint } from "./canvasPointer";
import { element, type Dispose } from "./dom";
import { isOverCanvas } from "./overCanvas";

export interface PlacementLabel {
  show(text: string, point: PixelPoint): void;
  hide(): void;
  dispose: Dispose;
}

const CURSOR_GAP = 10;

interface Size {
  readonly w: number;
  readonly h: number;
}

interface Spot {
  readonly left: number;
  readonly top: number;
}

function spotsAround({ sx, sy }: PixelPoint, size: Size): Spot[] {
  const above = sy - CURSOR_GAP - size.h;
  const below = sy + CURSOR_GAP * 2;
  return [
    { left: sx, top: above },
    { left: sx - size.w, top: above },
    { left: sx, top: below },
    { left: sx - size.w, top: below },
  ];
}

function canvasOffset(host: HTMLElement, canvas: HTMLElement): Spot {
  const hostBounds = host.getBoundingClientRect();
  const canvasBounds = canvas.getBoundingClientRect();
  return { left: canvasBounds.left - hostBounds.left, top: canvasBounds.top - hostBounds.top };
}

function fitsInside(canvas: HTMLElement, spot: Spot, size: Size): boolean {
  const { left, top } = spot;
  if (left < 0 || top < 0) return false;
  if (left + size.w > canvas.clientWidth || top + size.h > canvas.clientHeight) return false;
  const bounds = canvas.getBoundingClientRect();
  const corners = [
    [left, top],
    [left + size.w - 1, top],
    [left, top + size.h - 1],
    [left + size.w - 1, top + size.h - 1],
  ];
  return corners.every(([x, y]) => isOverCanvas(canvas, bounds.left + x, bounds.top + y));
}

function clampedInside(canvas: HTMLElement, spot: Spot, size: Size): Spot {
  return {
    left: Math.max(0, Math.min(spot.left, canvas.clientWidth - size.w)),
    top: Math.max(0, Math.min(spot.top, canvas.clientHeight - size.h)),
  };
}

function chooseSpot(canvas: HTMLElement, point: PixelPoint, size: Size): Spot {
  const spots = spotsAround(point, size);
  return (
    spots.find((spot) => fitsInside(canvas, spot, size)) ?? clampedInside(canvas, spots[0], size)
  );
}

export function createPlacementLabel(host: HTMLElement, canvas: HTMLElement): PlacementLabel {
  const label = element("div", "ui-placement-label");
  label.setAttribute("role", "status");
  label.hidden = true;
  host.append(label);
  return {
    show(text, point) {
      label.textContent = text;
      label.hidden = false;
      const spot = chooseSpot(canvas, point, { w: label.offsetWidth, h: label.offsetHeight });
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
