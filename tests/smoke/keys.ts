import type { Cdp } from "./cdp.ts";
import { sleep } from "./page.ts";

const SETTLE_MS = 150;

export async function pressKey(
  page: Cdp,
  key: string,
  code: string,
  keyCode: number,
): Promise<void> {
  const base = { code, key, windowsVirtualKeyCode: keyCode };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(SETTLE_MS);
}
