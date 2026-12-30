import type { Cdp } from "./cdp.ts";
import { saveScreenshot } from "./failureShot.ts";
import { pressPlaceReadyKey, readyCueProblems } from "./readyCue.ts";

const POLL_MS = 250;
const BUILD_WAIT_MS = 60000;
const SETTLE_MS = 400;
const SWEEP_X = { from: 520, to: 740, step: 18 };
const SWEEP_Y = { from: 245, to: 345, step: 12 };
const BUTTON_TEXT = "Power Plant";

const READ_STATE = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  if (!panel) return null;
  const buttons = [...panel.querySelectorAll("button")];
  const power = buttons.find((b) => b.textContent.startsWith(${JSON.stringify(BUTTON_TEXT)}));
  return {
    count: buttons.length,
    powerText: power ? power.textContent : null,
    powerDisabled: power ? power.disabled : null,
  };
})()`;
const POWER_BUTTON_CENTRE = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  const button = [...panel.querySelectorAll("button")].find((b) => b.textContent.startsWith(${JSON.stringify(BUTTON_TEXT)}));
  button.scrollIntoView({ block: "nearest" });
  const box = button.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;

interface PanelState {
  count: number;
  powerText: string | null;
  powerDisabled: boolean | null;
}

const sleep = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

async function evaluate<T>(page: Cdp, expression: string): Promise<T | undefined> {
  const reply = await page.send("Runtime.evaluate", { expression, returnByValue: true });
  return (reply.result as { value?: T } | undefined)?.value;
}

const readPanel = (page: Cdp): Promise<PanelState | null | undefined> =>
  evaluate<PanelState | null>(page, READ_STATE);

async function pressPowerButton(page: Cdp): Promise<void> {
  const at = await evaluate<Point>(page, POWER_BUTTON_CENTRE);
  if (!at) throw new Error("the Power Plant button has no position");
  await mouse(page, "mousePressed", at, { button: "left", clickCount: 1 });
  await mouse(page, "mouseReleased", at, { button: "left", clickCount: 1 });
  await sleep(SETTLE_MS);
}

async function waitForReady(page: Cdp): Promise<boolean> {
  for (let waited = 0; waited < BUILD_WAIT_MS; waited += POLL_MS) {
    if ((await readPanel(page))?.powerText?.includes("Ready") === true) return true;
    await sleep(POLL_MS);
  }
  return false;
}

async function mouse(page: Cdp, type: string, at: Point, extra: object = {}): Promise<void> {
  await page.send("Input.dispatchMouseEvent", { type, ...at, ...extra });
}

interface Point {
  x: number;
  y: number;
}

function sweepPoints(): Point[] {
  const points: Point[] = [];
  for (let y = SWEEP_Y.from; y <= SWEEP_Y.to; y += SWEEP_Y.step) {
    for (let x = SWEEP_X.from; x <= SWEEP_X.to; x += SWEEP_X.step) points.push({ x, y });
  }
  return points;
}

async function clickAt(page: Cdp, at: Point): Promise<void> {
  await mouse(page, "mouseMoved", at);
  const shotPath = process.env.SMOKE_GHOST_SCREENSHOT;
  if (shotPath) await saveScreenshot(page, shotPath);
  await mouse(page, "mousePressed", at, { button: "left", clickCount: 1 });
  await mouse(page, "mouseReleased", at, { button: "left", clickCount: 1 });
  await sleep(SETTLE_MS);
}

async function isStillReady(page: Cdp): Promise<boolean> {
  return (await readPanel(page))?.powerText?.includes("Ready") === true;
}

async function placeSomewhereOnTheSlab(page: Cdp): Promise<boolean> {
  for (const at of sweepPoints()) {
    await clickAt(page, at);
    if (!(await isStillReady(page))) return true;
  }
  return false;
}

export async function placementProblems(page: Cdp): Promise<string[]> {
  const listed = await readPanel(page);
  if (!listed) return ["the battle mounted no structure build list"];
  if (listed.powerText === null || listed.powerDisabled === true) {
    return ["the Power Plant cannot be queued at battle start"];
  }
  await pressPowerButton(page);
  if (!(await waitForReady(page))) return ["the queued Power Plant never became ready to place"];
  const cue = await readyCueProblems(page);
  await pressPlaceReadyKey(page);
  const placed = await placeSomewhereOnTheSlab(page);
  return placed ? cue : [...cue, "no click on the slab placed the Power Plant from its ghost"];
}
