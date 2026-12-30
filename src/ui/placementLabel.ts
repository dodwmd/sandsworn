import type { PixelPoint } from "./canvasPointer";
import { element, type Dispose } from "./dom";
import { overCanvasProbe } from "./overCanvas";

export interface PlacementLabel {
  show(text: string, point: PixelPoint): void;
  hide(): void;
  dispose: Dispose;
}

const CURSOR_GAP = 10;
const SAMPLE_STEP = 12;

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

function along(start: number, length: number): number[] {
  const inner = Array.from(
    { length: Math.ceil((length - 1) / SAMPLE_STEP) },
    (_, step) => start + step * SAMPLE_STEP,
  );
  return [...inner, start + length - 1];
}

function blockedSamples(canvas: HTMLElement, spot: Spot, size: Size): number {
  const bounds = canvas.getBoundingClientRect();
  const isOver = overCanvasProbe(canvas);
  const xs = along(spot.left, size.w);
  const ys = along(spot.top, size.h);
  return ys.flatMap((y) => xs.filter((x) => !isOver(bounds.left + x, bounds.top + y))).length;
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
    blocked: blockedSamples(canvas, spot, size),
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
