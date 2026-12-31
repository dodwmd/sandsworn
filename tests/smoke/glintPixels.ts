import type { Cdp } from "./cdp.ts";
import { evaluate } from "./page.ts";
import { scan, type Point, type Scan } from "./screenScan.ts";

const COLOUR_TOLERANCE = 12;
const MIN_SHADE = 0.3;
const MAX_SHADE = 1.1;

const minimapPixelAt = (cell: Point): string => `(() => {
  const canvas = document.querySelector("#ui canvas.ui-minimap");
  const { data } = canvas.getContext("2d").getImageData(${String(cell.x)}, ${String(cell.y)}, 1, 1);
  return [data[0], data[1], data[2]];
})()`;

export async function minimapColourAt(page: Cdp, cell: Point): Promise<number[]> {
  return ((await evaluate(page, minimapPixelAt(cell))) as number[] | undefined) ?? [];
}

async function sampleColour(png: string, at: Point): Promise<number[]> {
  const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
  const surface = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = surface.getContext("2d");
  if (!context) return [];
  context.drawImage(bitmap, 0, 0);
  const { data } = context.getImageData(at.x, at.y, 1, 1);
  return [data[0], data[1], data[2]];
}

export async function colourAt(page: Cdp, at: Point): Promise<number[]> {
  await evaluate(page, `document.getElementById("ui").style.visibility = "hidden"`);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  await evaluate(page, `document.getElementById("ui").style.visibility = ""`);
  const call = `(${sampleColour.toString()})(${JSON.stringify(String(shot.data))}, ${JSON.stringify(at)})`;
  return ((await evaluate(page, call, true)) as number[] | undefined) ?? [];
}

export const near = (colour: number[], want: number[]): boolean =>
  colour.length === 3 && want.every((value, i) => Math.abs(colour[i] - value) <= COLOUR_TOLERANCE);

export function nearShadeOf(colour: number[], want: number[]): boolean {
  if (colour.length !== 3) return false;
  const level = colour[1] / want[1];
  if (level < MIN_SHADE || level > MAX_SHADE) return false;
  return want.every((value, i) => Math.abs(colour[i] - value * level) <= COLOUR_TOLERANCE);
}

const SAND_LIT = [217, 186, 124];
const GLINT_LIT = [223, 128, 32];
const SHARES = [1, 0.85, 0.7, 0.55, 0.4];

const shade = (share: number): number[] =>
  SAND_LIT.map((sand, channel) => Math.round(sand + (GLINT_LIT[channel] - sand) * share));

export async function scanGlint(page: Cdp): Promise<Scan> {
  for (const share of SHARES) {
    const found = await scan(page, shade(share));
    if (found.spots.length > 0) return found;
  }
  return { count: 0, spots: [] };
}
