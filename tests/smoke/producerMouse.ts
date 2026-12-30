import type { Cdp } from "./cdp.ts";
import { sleep } from "./page.ts";

export interface Point {
  x: number;
  y: number;
}

const SETTLE_MS = 80;
const SHIFT = 8;

async function press(page: Cdp, at: Point, modifiers: number): Promise<void> {
  const base = { ...at, button: "left", clickCount: 1, modifiers };
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at, modifiers });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...base, buttons: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...base, buttons: 0 });
  await sleep(SETTLE_MS);
}

export const leftClick = (page: Cdp, at: Point): Promise<void> => press(page, at, 0);

export const shiftClick = (page: Cdp, at: Point): Promise<void> => press(page, at, SHIFT);

export interface SweepArea {
  halfWidth: number;
  halfHeight: number;
  step: number;
}

export function sweepAround(centre: Point, area: SweepArea): Point[] {
  const points: Point[] = [];
  for (let dy = -area.halfHeight; dy <= area.halfHeight; dy += area.step) {
    for (let dx = -area.halfWidth; dx <= area.halfWidth; dx += area.step) {
      points.push({ x: centre.x + dx, y: centre.y + dy });
    }
  }
  const distance = (at: Point): number => Math.hypot(at.x - centre.x, at.y - centre.y);
  return points.sort((a, b) => distance(a) - distance(b));
}
