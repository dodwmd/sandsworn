import { createHash } from "node:crypto";
import type { Cdp } from "./cdp.ts";
import { pauseSim } from "./workerProbe.ts";

const HOLD_MS = 800;
const SETTLE_MS = 300;
const WHEEL_X = 640;
const WHEEL_Y = 360;
const WHEEL_DELTA = 400;
const BOX_WAIT_MS = 6000;
const BOX_FROM = { x: 40, y: 40 };
const BOX_TO = { x: 1240, y: 520 };
const ORDER_AT = { x: 640, y: 300 };

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function frameHash(page: Cdp): Promise<string> {
  await sleep(SETTLE_MS);
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  return createHash("sha256").update(String(shot.data)).digest("hex");
}

const SETTLE_TRIES = 20;

async function settledFrameHash(page: Cdp): Promise<string | undefined> {
  let previous = await frameHash(page);
  for (let tries = 0; tries < SETTLE_TRIES; tries++) {
    const current = await frameHash(page);
    if (current === previous) return current;
    previous = current;
  }
  return undefined;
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

interface Point {
  x: number;
  y: number;
}

async function minimapPoint(page: Cdp): Promise<Point | undefined> {
  const reply = await page.send("Runtime.evaluate", {
    expression: `(() => {
      const r = document.querySelector("#ui .ui-minimap")?.getBoundingClientRect();
      return r ? { x: r.left + r.width * 0.15, y: r.top + r.height * 0.15 } : null;
    })()`,
    returnByValue: true,
  });
  return (reply.result as { value?: Point | null } | undefined)?.value ?? undefined;
}

async function mouseButton(page: Cdp, type: string, at: Point): Promise<void> {
  await page.send("Input.dispatchMouseEvent", {
    type,
    ...at,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: 1,
  });
}

async function minimapProblems(page: Cdp): Promise<string[]> {
  const before = await settledFrameHash(page);
  if (before === undefined) return ["the view never settled before the minimap click"];
  const at = await minimapPoint(page);
  if (!at) return ["the battle view mounted no minimap"];
  await mouseButton(page, "mousePressed", at);
  await mouseButton(page, "mouseReleased", at);
  return (await frameHash(page)) === before ? ["clicking the minimap did not move the view"] : [];
}

async function boxShown(page: Cdp): Promise<boolean> {
  const reply = await page.send("Runtime.evaluate", {
    expression: `document.querySelector("#ui .ui-selection-box")?.hidden === false`,
    returnByValue: true,
  });
  return (reply.result as { value?: boolean } | undefined)?.value === true;
}

async function waitForBox(page: Cdp): Promise<boolean> {
  for (let waited = 0; waited < BOX_WAIT_MS; waited += SETTLE_MS) {
    if (await boxShown(page)) return true;
    await sleep(SETTLE_MS);
  }
  return false;
}

async function selectionBoxProblems(page: Cdp): Promise<string[]> {
  await mouseButton(page, "mousePressed", BOX_FROM);
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    ...BOX_TO,
    button: "left",
    buttons: 1,
  });
  const shown = await waitForBox(page);
  await mouseButton(page, "mouseReleased", BOX_TO);
  return shown ? [] : ["dragging on the canvas drew no selection box"];
}

async function rightClick(page: Cdp, at: Point): Promise<void> {
  const base = { ...at, button: "right", buttons: 2, clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...base });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...base, buttons: 0 });
}

async function orderProblems(page: Cdp): Promise<string[]> {
  await rightClick(page, ORDER_AT);
  await holdKey(page, "KeyX", "x", 88);
  await sleep(SETTLE_MS);
  const reply = await page.send("Runtime.evaluate", {
    expression: `document.querySelector('#ui [role="alert"]')?.textContent ?? null`,
    returnByValue: true,
  });
  const alert = (reply.result as { value?: string | null } | undefined)?.value;
  return typeof alert === "string" ? [`orders raised an error screen: ${alert}`] : [];
}

export async function cameraProblems(page: Cdp): Promise<string[]> {
  const problems: string[] = [];
  await pauseSim(page);
  const idle = await frameHash(page);
  if ((await frameHash(page)) !== idle) problems.push("idle battle view is not stable");
  await holdKey(page, "KeyW", "w", 87);
  const panned = await frameHash(page);
  if (panned === idle) problems.push("holding W did not change the canvas: pan is dead");
  await wheelZoomOut(page);
  const zoomed = await frameHash(page);
  if (zoomed === panned) problems.push("mouse wheel did not change the canvas");
  problems.push(...(await selectionBoxProblems(page)));
  problems.push(...(await orderProblems(page)));
  problems.push(...(await minimapProblems(page)));
  return problems;
}
