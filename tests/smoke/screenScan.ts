import type { Cdp } from "./cdp.ts";
import { evaluate } from "./page.ts";

export interface Point {
  x: number;
  y: number;
}

export interface Scan {
  count: number;
  spots: Point[];
}

export const SCAN_WIDTH = 1000;
const COLOUR_TOLERANCE = 10;
const MAX_SPOTS = 12;
const SPOT_GAP_PX = 30;
const HELD: Record<string, number> = { left: 1, right: 2 };

async function scanScreen(
  scope: { document: Document },
  png: string,
  want: { rgb: number[]; tolerance: number; width: number; maxSpots: number; gap: number },
): Promise<Scan> {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const width = Math.min(want.width, bitmap.width);
  const height = bitmap.height;
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext("2d");
  if (!context) return { count: 0, spots: [] };
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const matches = (x: number, y: number): boolean => {
    const at = (y * width + x) * 4;
    return [0, 1, 2].every((c) => Math.abs(data[at + c] - want.rgb[c]) <= want.tolerance);
  };
  const solid = (x: number, y: number): boolean => {
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) if (!matches(x + dx, y + dy)) return false;
    return true;
  };
  const apart = (spots: Point[], x: number, y: number): boolean =>
    spots.every((s) => Math.hypot(s.x - x, s.y - y) >= want.gap);
  let count = 0;
  const spots: Point[] = [];
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      if (!matches(x, y)) continue;
      count++;
      if (spots.length < want.maxSpots && apart(spots, x, y) && solid(x, y)) spots.push({ x, y });
    }
  }
  return { count, spots };
}

export async function scan(page: Cdp, rgb: number[]): Promise<Scan> {
  await evaluate(page, `document.getElementById("ui").style.visibility = "hidden"`);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  await evaluate(page, `document.getElementById("ui").style.visibility = ""`);
  const want = {
    rgb,
    tolerance: COLOUR_TOLERANCE,
    width: SCAN_WIDTH,
    maxSpots: MAX_SPOTS,
    gap: SPOT_GAP_PX,
  };
  const call = `(${scanScreen.toString()})(window, ${JSON.stringify(String(shot.data))}, ${JSON.stringify(want)})`;
  return ((await evaluate(page, call, true)) as Scan | undefined) ?? { count: 0, spots: [] };
}

async function mouse(page: Cdp, type: string, at: Point, button: string): Promise<void> {
  await page.send("Input.dispatchMouseEvent", {
    type,
    ...at,
    button,
    buttons: type === "mouseReleased" ? 0 : HELD[button],
    clickCount: 1,
  });
}

export async function click(page: Cdp, at: Point, button: string): Promise<void> {
  await mouse(page, "mousePressed", at, button);
  await mouse(page, "mouseReleased", at, button);
}

export async function drag(page: Cdp, from: Point, to: Point): Promise<void> {
  await mouse(page, "mousePressed", from, "left");
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    ...to,
    button: "left",
    buttons: 1,
  });
  await mouse(page, "mouseReleased", to, "left");
}
