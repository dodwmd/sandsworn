import type { Cdp } from "./cdp.ts";
import { saveScreenshot } from "./failureShot.ts";
import { pressKey } from "./keys.ts";
import { evaluate, sleep } from "./page.ts";

const KEY_C = 67;
export const SLAB_LABEL = "Concrete Slab";
const PLANT_LABEL = "Power Plant";
const SETTLE_MS = 300;
const POLL_MS = 250;
const BUILD_WAIT_MS = 60000;
const SWEEP: { x: number[]; y: number[]; step: number } = { x: [470, 640], y: [385, 425], step: 9 };
const ARRIVAL_MS = 110;
const SPIRAL_REACH = 5;
const SPIRAL_STEP = 7;
const BLOCK_SIDE = 2;

export interface Point {
  x: number;
  y: number;
}

interface Cell {
  x: number;
  y: number;
}

const HOOK_WORKERS = `(() => {
  window.__slabEvents = [];
  window.__structureTiles = [];
  for (const worker of window.__simWorkers ?? []) {
    worker.addEventListener("message", (event) => {
      const data = event.data;
      if (!data || data.type !== "snapshot") return;
      for (const e of data.events) {
        if (e.type === "slabPlaced") window.__slabEvents.push({ x: e.x, y: e.y });
      }
      const { x, y, kind } = data.entities;
      window.__structureTiles = Array.from(kind, (k, i) => (k === 2 ? { x: x[i], y: y[i] } : null)).filter(Boolean);
    });
  }
  return (window.__simWorkers ?? []).length;
})()`;

const buttonCentre = (label: string): string => `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  const button = [...(panel?.querySelectorAll("button") ?? [])].find((b) => b.textContent.startsWith(${JSON.stringify(label)}));
  if (!button) return null;
  button.scrollIntoView({ block: "nearest" });
  const box = button.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, disabled: button.disabled, text: button.textContent };
})()`;

interface Button extends Point {
  disabled: boolean;
  text: string;
}

export const mouse = async (
  page: Cdp,
  type: string,
  at: Point,
  extra: object = {},
): Promise<void> => {
  await page.send("Input.dispatchMouseEvent", { type, ...at, ...extra });
};

async function leftClick(page: Cdp, at: Point): Promise<void> {
  await mouse(page, "mouseMoved", at);
  await mouse(page, "mousePressed", at, { button: "left", clickCount: 1 });
  await mouse(page, "mouseReleased", at, { button: "left", clickCount: 1 });
}

async function readButton(page: Cdp, label: string): Promise<Button | undefined> {
  const found = await evaluate(page, buttonCentre(label));
  return found === null || found === undefined ? undefined : (found as Button);
}

export async function pressButton(page: Cdp, label: string): Promise<boolean> {
  const button = await readButton(page, label);
  if (!button || button.disabled) return false;
  await leftClick(page, button);
  await sleep(SETTLE_MS);
  return true;
}

export async function placedSlabs(page: Cdp): Promise<Cell[]> {
  return ((await evaluate(page, "window.__slabEvents")) as Cell[] | undefined) ?? [];
}

async function structureTiles(page: Cdp): Promise<Cell[]> {
  return ((await evaluate(page, "window.__structureTiles")) as Cell[] | undefined) ?? [];
}

const same = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y;

export function sweepPoints(): Point[] {
  const points: Point[] = [];
  for (let x = SWEEP.x[1]; x >= SWEEP.x[0]; x -= SWEEP.step) {
    for (let y = SWEEP.y[0]; y <= SWEEP.y[1]; y += SWEEP.step) points.push({ x, y });
  }
  return points;
}

function spiralPoints(centre: Point): Point[] {
  const points: Point[] = [];
  for (let dy = -SPIRAL_REACH; dy <= SPIRAL_REACH; dy++) {
    for (let dx = -SPIRAL_REACH; dx <= SPIRAL_REACH; dx++) {
      points.push({ x: centre.x + dx * SPIRAL_STEP, y: centre.y + dy * SPIRAL_STEP });
    }
  }
  return points;
}

interface Laid {
  cell: Cell;
  at: Point;
}

async function clickLaying(
  page: Cdp,
  points: readonly Point[],
  laid: Laid[],
  stopWhen: (laid: readonly Laid[]) => boolean,
): Promise<void> {
  for (const at of points) {
    const before = (await placedSlabs(page)).length;
    await leftClick(page, at);
    await sleep(ARRIVAL_MS);
    const after = await placedSlabs(page);
    if (after.length === before + 1) laid.push({ cell: after[before], at });
    if (stopWhen(laid)) return;
  }
}

async function firstSlab(page: Cdp): Promise<Laid | undefined> {
  const laid: Laid[] = [];
  await clickLaying(page, sweepPoints(), laid, (all) => all.length > 0);
  return laid[0];
}

function blockCorner(laid: readonly Laid[]): Laid | undefined {
  const has = (cell: Cell): boolean => laid.some((entry) => same(entry.cell, cell));
  return laid.find(({ cell }) => {
    const offsets = [0, BLOCK_SIDE - 1];
    return offsets.every((dy) => offsets.every((dx) => has({ x: cell.x + dx, y: cell.y + dy })));
  });
}

async function waitForReady(page: Cdp): Promise<boolean> {
  for (let waited = 0; waited < BUILD_WAIT_MS; waited += POLL_MS) {
    if ((await readButton(page, PLANT_LABEL))?.text.includes("Ready") === true) return true;
    await sleep(POLL_MS);
  }
  return false;
}

export async function escape(page: Cdp): Promise<void> {
  const key = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

async function plantOn(page: Cdp, corner: Laid): Promise<string[]> {
  await escape(page);
  await pressButton(page, PLANT_LABEL);
  if (!(await waitForReady(page))) return ["the Power Plant for the new slab never became ready"];
  await pressButton(page, PLANT_LABEL);
  await leftClick(page, corner.at);
  await sleep(SETTLE_MS * 2);
  const standing = (await structureTiles(page)).some((tile) => same(tile, corner.cell));
  return standing
    ? []
    : [`no Power Plant stands on the new slab block at ${corner.cell.x},${corner.cell.y}`];
}

async function layBlock(page: Cdp, first: Laid): Promise<Laid | undefined> {
  const laid: Laid[] = [first];
  await clickLaying(page, spiralPoints(first.at), laid, (all) => blockCorner(all) !== undefined);
  return blockCorner(laid);
}

export async function slabProblems(page: Cdp): Promise<string[]> {
  if ((await evaluate(page, HOOK_WORKERS)) === 0) return ["no sim worker to watch for slabs"];
  const listed = await readButton(page, SLAB_LABEL);
  if (!listed || listed.disabled) return ["the Structures list offers no usable Concrete Slab"];
  await pressKey(page, "c", "KeyC", KEY_C);
  const first = await firstSlab(page);
  if (!first) return ["no click beside the base placed a slab from the ghost"];
  const corner = await layBlock(page, first);
  if (!corner) return ["clicks in slab mode did not lay a 2x2 block of slabs"];
  const problems = await plantOn(page, corner);
  const shotPath = process.env.SMOKE_SLAB_SCREENSHOT;
  if (shotPath) await saveScreenshot(page, shotPath);
  return problems;
}
