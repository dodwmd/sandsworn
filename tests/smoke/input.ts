import { createHash } from "node:crypto";
import type { Cdp } from "./cdp.ts";

const HOLD_MS = 800;
const SETTLE_MS = 300;
const WHEEL_X = 640;
const WHEEL_Y = 360;
const WHEEL_DELTA = 400;

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function frameHash(page: Cdp): Promise<string> {
  await sleep(SETTLE_MS);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  return createHash("sha256").update(String(shot.data)).digest("hex");
}

async function holdKey(page: Cdp, code: string, key: string, keyCode: number): Promise<void> {
  const base = { code, key, windowsVirtualKeyCode: keyCode };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...base });
  await sleep(HOLD_MS);
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function wheelZoomOut(page: Cdp): Promise<void> {
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: WHEEL_X,
    y: WHEEL_Y,
    deltaX: 0,
    deltaY: WHEEL_DELTA,
  });
}

export async function cameraProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  const idle = await frameHash(page);
  if ((await frameHash(page)) !== idle) problems.push("idle battle view is not stable");
  await holdKey(page, "KeyW", "w", 87);
  const panned = await frameHash(page);
  if (panned === idle) problems.push("holding W did not change the canvas: pan is dead");
  await wheelZoomOut(page);
  if ((await frameHash(page)) === panned) problems.push("mouse wheel did not change the canvas");
  return problems;
}
