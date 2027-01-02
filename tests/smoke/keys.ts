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

const KEY_ENTER = 13;

const SHIFT_MODIFIER = 8;

export async function pressEnter(page: Cdp, shift = false): Promise<void> {
  const base = {
    code: "Enter",
    key: "Enter",
    windowsVirtualKeyCode: KEY_ENTER,
    text: "\r",
    modifiers: shift ? SHIFT_MODIFIER : 0,
  };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  await sleep(SETTLE_MS);
}
