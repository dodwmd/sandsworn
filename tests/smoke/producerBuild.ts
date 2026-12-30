import type { Cdp } from "./cdp.ts";
import { pressPlaceReadyKey } from "./readyCue.ts";
import { waitFor } from "./commandWire.ts";
import { evaluate, sleep } from "./page.ts";
import { leftClick, type Point } from "./producerMouse.ts";

const BUILD_WAIT_MS = 90000;
const POLL_MS = 250;
const SETTLE_MS = 200;
const PLACED_WAIT_MS = 350;
const FRONT_ROWS = { left: -110, right: 170, bottom: 130, top: -30, columnStep: 16, rowStep: 12 };
const BASE_ON_MINIMAP = { x: 14 / 96, y: 80 / 96 };

export const BARRACKS = "Barracks";

const LIST_BUTTON = (label: string): string => `(() => {
  const panel = document.querySelector('#ui section[aria-label="Structures"]');
  const button = [...(panel?.querySelectorAll("button") ?? [])].find((b) => b.textContent.startsWith(${JSON.stringify(label)}));
  if (!button) return null;
  button.scrollIntoView({ block: "nearest" });
  const box = button.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, text: button.textContent, disabled: button.disabled };
})()`;

interface ListButton extends Point {
  text: string;
  disabled: boolean;
}

const readButton = async (page: Cdp): Promise<ListButton | null> =>
  ((await evaluate(page, LIST_BUTTON(BARRACKS))) as ListButton | null | undefined) ?? null;

async function waitReady(page: Cdp): Promise<boolean> {
  for (let waited = 0; waited < BUILD_WAIT_MS; waited += POLL_MS) {
    if ((await readButton(page))?.text.includes("Ready") === true) return true;
    await sleep(POLL_MS);
  }
  return false;
}

const MINIMAP_POINT = `(() => {
  const box = document.querySelector("#ui .ui-minimap").getBoundingClientRect();
  return { x: box.left + box.width * ${String(BASE_ON_MINIMAP.x)}, y: box.top + box.height * ${String(BASE_ON_MINIMAP.y)}, w: innerWidth, h: innerHeight };
})()`;

async function centreOnBase(page: Cdp): Promise<Point> {
  const target = (await evaluate(page, MINIMAP_POINT)) as Point & { w: number; h: number };
  await leftClick(page, target);
  return { x: target.w / 2, y: target.h / 2 };
}

async function stoppedBeingReady(page: Cdp): Promise<boolean> {
  return (await readButton(page))?.text.includes("Ready") !== true;
}

function frontRowsFirst(centre: Point): Point[] {
  const points: Point[] = [];
  for (let dy = FRONT_ROWS.bottom; dy >= FRONT_ROWS.top; dy -= FRONT_ROWS.rowStep) {
    for (let dx = FRONT_ROWS.left; dx <= FRONT_ROWS.right; dx += FRONT_ROWS.columnStep) {
      points.push({ x: centre.x + dx, y: centre.y + dy });
    }
  }
  return points;
}

async function placeOnSlab(page: Cdp, centre: Point): Promise<Point | undefined> {
  for (const at of frontRowsFirst(centre)) {
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
    await leftClick(page, at);
    if (await waitFor(() => stoppedBeingReady(page), PLACED_WAIT_MS)) return at;
  }
  return undefined;
}

export async function buildBarracks(page: Cdp): Promise<Point | string> {
  const listed = await readButton(page);
  if (!listed || listed.disabled)
    return `the ${BARRACKS} cannot be queued from the Structures list`;
  await leftClick(page, listed);
  if (!(await waitReady(page))) {
    return `the queued ${BARRACKS} never became ready (list shows ${JSON.stringify(await readButton(page))})`;
  }
  const centre = await centreOnBase(page);
  await pressPlaceReadyKey(page);
  await sleep(SETTLE_MS);
  const at = await placeOnSlab(page, centre);
  return at ?? `no click on the slab placed the ${BARRACKS}`;
}
