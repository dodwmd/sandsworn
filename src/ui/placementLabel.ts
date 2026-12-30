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

function blockedCorners(canvas: HTMLElement, spot: Spot, size: Size): number {
  const { left, top } = spot;
  const bounds = canvas.getBoundingClientRect();
  const corners = [
    [left, top],
    [left + size.w - 1, top],
    [left, top + size.h - 1],
    [left + size.w - 1, top + size.h - 1],
  ];
  return corners.filter(([x, y]) => !isOverCanvas(canvas, bounds.left + x, bounds.top + y)).length;
}

function clampedInside(canvas: HTMLElement, spot: Spot, size: Size): Spot {
  return {
    left: Math.max(0, Math.min(spot.left, canvas.clientWidth - size.w)),
    top: Math.max(0, Math.min(spot.top, canvas.clientHeight - size.h)),
  };
}

interface Choice {
  readonly spot: Spot;
  readonly clear: boolean;
}

function chooseSpot(canvas: HTMLElement, point: PixelPoint, size: Size): Choice {
  const ranked = spotsAround(point, size).map((spot) => ({
    spot,
    blocked: blockedCorners(canvas, spot, size),
  }));
  const best = ranked.reduce(
    (kept, next) => (next.blocked < kept.blocked ? next : kept),
    ranked[0],
  );
  return { spot: clampedInside(canvas, best.spot, size), clear: best.blocked === 0 };
}

export function createPlacementLabel(host: HTMLElement, canvas: HTMLElement): PlacementLabel {
  const label = element("div", "ui-placement-label");
  label.setAttribute("role", "status");
  label.hidden = true;
  host.append(label);
  let lastClear: Spot | undefined;
  return {
    show(text, point) {
      label.textContent = text;
      label.hidden = false;
      const choice = chooseSpot(canvas, point, { w: label.offsetWidth, h: label.offsetHeight });
      if (choice.clear) lastClear = choice.spot;
      const spot = lastClear ?? choice.spot;
      const offset = canvasOffset(host, canvas);
      label.style.left = `${String(offset.left + spot.left)}px`;
      label.style.top = `${String(offset.top + spot.top)}px`;
    },
    hide() {
      label.hidden = true;
      lastClear = undefined;
    },
    dispose() {
      label.remove();
    },
  };
}
