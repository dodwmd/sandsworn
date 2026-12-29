import type { Cdp } from "./cdp.ts";
import { recordWire, sentCommands } from "./commandWire.ts";
import { saveScreenshot } from "./failureShot.ts";
import { evaluate, sleep } from "./page.ts";
import type { Point } from "./screenScan.ts";

const SOLD = "Power Plant";
const SWEEP = { x: [480, 860], y: [220, 380], step: 14 };
const SETTLE_MS = 60;
const POLL_MS = 100;
const WAIT_MS = 5000;
const DELETE_KEY = { code: "Delete", key: "Delete", windowsVirtualKeyCode: 46 };

const READ_STRUCTURE = `(() => {
  const panel = document.querySelector("#ui .ui-structure");
  if (!panel || panel.hidden) return null;
  const sell = panel.querySelector("button");
  return { text: panel.textContent, sell: sell ? sell.textContent : "" };
})()`;
const READ_GLINT = `(() => {
  const panel = document.querySelector('#ui section[aria-label="Battle status"]');
  const found = panel && /Glint (\\d+)/.exec(panel.textContent);
  return found ? Number(found[1]) : null;
})()`;
const SELL_BUTTON_CENTRE = `(() => {
  const box = document.querySelector("#ui .ui-structure button").getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
})()`;

interface StructurePanel {
  text: string;
  sell: string;
}

const readPanel = async (page: Cdp): Promise<StructurePanel | null> =>
  ((await evaluate(page, READ_STRUCTURE)) as StructurePanel | null | undefined) ?? null;

const readGlint = async (page: Cdp): Promise<number> =>
  ((await evaluate(page, READ_GLINT)) as number | null | undefined) ?? Number.NaN;

async function leftClick(page: Cdp, at: Point): Promise<void> {
  const base = { ...at, button: "left", clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...base, buttons: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...base, buttons: 0 });
  await sleep(SETTLE_MS);
}

function sweepPoints(): Point[] {
  const points: Point[] = [];
  for (let y = SWEEP.y[0]; y <= SWEEP.y[1]; y += SWEEP.step) {
    for (let x = SWEEP.x[0]; x <= SWEEP.x[1]; x += SWEEP.step) points.push({ x, y });
  }
  return points;
}

async function selectPlant(page: Cdp): Promise<Point | undefined> {
  for (const at of sweepPoints()) {
    await leftClick(page, at);
    if ((await readPanel(page))?.text.includes(SOLD) === true) return at;
  }
  return undefined;
}

async function waitUntil(check: () => Promise<boolean>): Promise<boolean> {
  for (let waited = 0; waited < WAIT_MS; waited += POLL_MS) {
    if (await check()) return true;
    await sleep(POLL_MS);
  }
  return false;
}

const panelGone = async (page: Cdp): Promise<boolean> => (await readPanel(page)) === null;

async function pressSellButton(page: Cdp): Promise<void> {
  const at = (await evaluate(page, SELL_BUTTON_CENTRE)) as Point;
  await leftClick(page, at);
}

async function pressDelete(page: Cdp): Promise<void> {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...DELETE_KEY });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...DELETE_KEY });
}

interface Sale {
  at: Point;
  before: number;
  refund: number;
}

async function startSale(page: Cdp, label: string): Promise<Sale | string> {
  const at = await selectPlant(page);
  const shown = await readPanel(page);
  if (!at || !shown) return `no click found a ${SOLD} to sell with ${label}`;
  const shot = process.env.SMOKE_SELL_SCREENSHOT;
  if (shot) await saveScreenshot(page, shot);
  const refund = Number(/\+(\d+) glint/.exec(shown.sell)?.[1]);
  return { at, before: await readGlint(page), refund };
}

async function finishSale(page: Cdp, sale: Sale, label: string): Promise<string[]> {
  const problems: string[] = [];
  if (!(await waitUntil(() => panelGone(page)))) problems.push(`${label}: the panel stayed open`);
  const risen = await waitUntil(async () => (await readGlint(page)) >= sale.before + sale.refund);
  if (!risen) problems.push(`${label}: glint did not rise by the refund of ${String(sale.refund)}`);
  await leftClick(page, sale.at);
  if ((await readPanel(page))?.text.includes(SOLD) === true) {
    problems.push(`${label}: the sold ${SOLD} could still be selected`);
  }
  return problems;
}

async function sellWith(page: Cdp, label: string, press: () => Promise<void>): Promise<string[]> {
  const sale = await startSale(page, label);
  if (typeof sale === "string") return [sale];
  const sent = (await sentCommands(page)).length;
  await press();
  const problems = await finishSale(page, sale, label);
  const sells = (await sentCommands(page)).slice(sent).filter((c) => c.type === "sell");
  if (sells.length !== 1)
    problems.push(`${label}: ${String(sells.length)} sell commands were sent`);
  return problems;
}

export async function sellProblems(page: Cdp): Promise<string[]> {
  await recordWire(page);
  const problems = await sellWith(page, "the Sell button", () => pressSellButton(page));
  problems.push(...(await sellWith(page, "the Delete key", () => pressDelete(page))));
  return problems;
}
