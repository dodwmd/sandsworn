import type { Cdp } from "./cdp.ts";
import { evaluate, sleep } from "./page.ts";
import type { Point } from "./screenScan.ts";

export const GLINT_RGB = [223, 128, 32];
export const SAND_RGB = [217, 186, 124];
export const MINIMAP_GLINT_RGB = [232, 120, 40];
export const MINIMAP_SAND_RGB = [214, 183, 118];
export const SETTLE_MS = 500;

const HOVER_MS = 250;
const TIP_AMOUNT = /^Glint: (\d+)$/;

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
