import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import { click, type Point } from "./screenScan.ts";

export interface MapSize {
  readonly width: number;
  readonly height: number;
}

export const SAND_RGB = [217, 186, 124];
export const MINIMAP_SAND_RGB = [214, 183, 118];
export const SETTLE_MS = 500;

const HOVER_MS = 250;
const TIP_AMOUNT = /^Glint: (\d+)(?:Last seen)?$/;

const READ_TIP = `(() => {
  const tip = document.querySelector('#ui [role="tooltip"]');
  return tip && !tip.hidden ? tip.textContent : null;
})()`;

const rectOf = (selector: string): string => `(() => {
  const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return [r.left, r.top, r.width, r.height];
})()`;

export async function rect(page: Cdp, selector: string): Promise<number[]> {
  return ((await evaluate(page, rectOf(selector))) as number[] | undefined) ?? [0, 0, 0, 0];
}

export async function readTip(page: Cdp): Promise<string | null> {
  return ((await evaluate(page, READ_TIP)) as string | null | undefined) ?? null;
}

export async function hover(page: Cdp, at: Point, waitMs = HOVER_MS): Promise<string | null> {
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    ...at,
    button: "none",
    buttons: 0,
  });
  await sleep(waitMs);
  return readTip(page);
}

export function amountOf(tip: string | null): number | undefined {
  const amount = TIP_AMOUNT.exec(tip ?? "")?.[1];
  return amount === undefined ? undefined : Number(amount);
}

export async function centrePixel(page: Cdp): Promise<Point> {
  const [width, height] = (await evaluate(page, `[innerWidth, innerHeight]`)) as number[];
  return { x: width / 2, y: height / 2 };
}

export async function centreCameraOn(page: Cdp, cell: Point, map: MapSize): Promise<void> {
  const [left, top, width, height] = await rect(page, "#ui .ui-minimap");
  const at = {
    x: left + ((cell.x + 0.5) * width) / map.width,
    y: top + ((cell.y + 0.5) * height) / map.height,
  };
  await click(page, at, "left");
  await sleep(SETTLE_MS);
}
